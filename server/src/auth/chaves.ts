import { hkdfSync, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * Sem SEGREDO_SESSAO no .env, o segredo é gerado na 1ª subida e guardado no arquivo
 * "segredo-sessao", ao lado do banco (no Docker, dentro do volume), só com leitura para o dono. Fica
 * fora do banco de propósito: um backup do banco sozinho não abre os segredos da verificação em
 * duas etapas. Sem ele, cada reinício trocaria a chave e o TOTP de todos deixaria de funcionar.
 * Devolve null com o banco em memória (testes). Um arquivo estragado para a subida: trocar o
 * segredo em silêncio derrubaria o TOTP de todos.
 */
export function segredoGuardado(arquivoBanco: string): { segredo: string; arquivo: string; criado: boolean } | null {
  if (arquivoBanco === ":memory:") return null;
  const pasta = path.dirname(path.resolve(arquivoBanco));
  const arquivo = path.join(pasta, "segredo-sessao");
  mkdirSync(pasta, { recursive: true });
  try {
    const novo = randomBytes(32).toString("hex");
    writeFileSync(arquivo, `${novo}\n`, { flag: "wx", mode: 0o600 });
    return { segredo: novo, arquivo, criado: true };
  } catch (erro) {
    if ((erro as NodeJS.ErrnoException).code !== "EEXIST") throw erro;
  }
  const segredo = readFileSync(arquivo, "utf8").trim();
  if (segredo.length < 32) {
    throw new Error(
      `O arquivo ${arquivo} (segredo-sessao) está vazio ou curto demais. Restaure-o do backup do volume, ou apague-o para gerar outro (quem usa a verificação em duas etapas terá de ligá-la de novo).`,
    );
  }
  return { segredo, arquivo, criado: false };
}

/**
 * Para que cada subchave serve. O nome entra no "info" do HKDF: chaves de usos diferentes saem
 * independentes, e vazar uma não revela as outras nem o SEGREDO_SESSAO.
 */
export type UsoChave = "sso-estado" | "mfa" | "mfa-desafio" | "chave-acesso-desafio";

const SAL = Buffer.from("issue-doc-generator/v1", "utf8");

/**
 * Subchaves derivadas do SEGREDO_SESSAO por HKDF-SHA256 (RFC 5869), uma por uso. Sem segredo, usa
 * um aleatório deste processo (as subchaves mudam a cada reinício).
 */
export function criarChaves(segredo: string) {
  const base = segredo ? Buffer.from(segredo, "utf8") : randomBytes(32);
  const cache = new Map<UsoChave, Buffer>();
  return {
    segredoTemporario: !segredo,
    /** 32 bytes para o uso pedido; sempre a mesma enquanto o segredo não muda. */
    chave(uso: UsoChave): Buffer {
      let k = cache.get(uso);
      if (!k) {
        k = Buffer.from(hkdfSync("sha256", base, SAL, `issue-doc-generator/${uso}`, 32));
        cache.set(uso, k);
      }
      return k;
    },
  };
}

export type Chaves = ReturnType<typeof criarChaves>;
