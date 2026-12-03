import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { montarApp } from "../src/app.js";
import { segredoGuardado } from "../src/auth/chaves.js";
import { codigoDoPasso, deBase32, passoEm } from "../src/auth/totp.js";
import { carregarConfig } from "../src/config.js";
import { EMAIL_TESTE, SENHA_TESTE, USUARIO_TESTE } from "./fixtures/login.js";

const pastaNova = () => mkdtempSync(path.join(tmpdir(), "segredo-"));

describe("segredo guardado ao lado do banco (SEGREDO_SESSAO vazio)", () => {
  it("é criado uma vez, com 64 caracteres hexadecimais, e reaproveitado depois", () => {
    const banco = path.join(pastaNova(), "issue-doc-generator.db");
    const primeiro = segredoGuardado(banco);
    expect(primeiro).toMatchObject({ criado: true, arquivo: path.join(path.dirname(banco), "segredo-sessao") });
    expect(primeiro!.segredo).toMatch(/^[0-9a-f]{64}$/);
    expect(readFileSync(primeiro!.arquivo, "utf8").trim()).toBe(primeiro!.segredo);
    expect(segredoGuardado(banco)).toEqual({ ...primeiro, criado: false });
  });

  it("no Linux, o arquivo só pode ser lido pelo dono", () => {
    const { arquivo } = segredoGuardado(path.join(pastaNova(), "x.db"))!;
    if (process.platform !== "win32") expect(statSync(arquivo).mode & 0o077).toBe(0);
  });

  it("um arquivo vazio ou curto demais não vale: a subida para, em vez de trocar o segredo calado", () => {
    const banco = path.join(pastaNova(), "x.db");
    const { arquivo } = segredoGuardado(banco)!;
    for (const ruim of ["", "curto"]) {
      writeFileSync(arquivo, ruim);
      expect(() => segredoGuardado(banco), JSON.stringify(ruim)).toThrow(/segredo-sessao/);
    }
  });

  it("com o banco em memória (testes), não grava nada", () => {
    expect(segredoGuardado(":memory:")).toBeNull();
  });
});

describe("verificação em duas etapas sem SEGREDO_SESSAO", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-03T12:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  const codigo = (segredo: string) => codigoDoPasso(deBase32(segredo), passoEm(Date.now()));
  const cookieDe = (r: { headers: Record<string, unknown> }) => String([r.headers["set-cookie"]].flat()[0]).split(";")[0];

  it("continua valendo depois de reiniciar o servidor", async () => {
    const banco = path.join(pastaNova(), "issue-doc-generator.db");
    const config = carregarConfig({ ARQUIVO_BANCO: banco, USUARIOS_PERMITIDOS: USUARIO_TESTE });
    expect(config.segredoSessao).toBe("");

    const a = await montarApp(config);
    const cookie = cookieDe(await a.inject({ method: "POST", url: "/api/login", payload: { email: EMAIL_TESTE, senha: SENHA_TESTE } }));
    const { segredo } = (await a.inject({ method: "POST", url: "/api/mfa/iniciar", headers: { cookie }, payload: {} })).json();
    expect((await a.inject({ method: "POST", url: "/api/mfa/ativar", headers: { cookie }, payload: { codigo: codigo(segredo) } })).statusCode).toBe(200);
    await a.close();
    expect(existsSync(path.join(path.dirname(banco), "segredo-sessao"))).toBe(true);

    vi.advanceTimersByTime(31_000);
    const b = await montarApp(config);
    const { desafio } = (await b.inject({ method: "POST", url: "/api/login", payload: { email: EMAIL_TESTE, senha: SENHA_TESTE } })).json();
    const ok = await b.inject({ method: "POST", url: "/api/login/mfa", payload: { desafio, codigo: codigo(segredo) } });
    expect(ok.statusCode).toBe(200);
    await b.close();
  });

  it("com SEGREDO_SESSAO no .env, usa ele e não cria o arquivo", async () => {
    const banco = path.join(pastaNova(), "issue-doc-generator.db");
    const a = await montarApp(carregarConfig({ ARQUIVO_BANCO: banco, USUARIOS_PERMITIDOS: USUARIO_TESTE, SEGREDO_SESSAO: "segredo-do-env" }));
    await a.close();
    expect(existsSync(path.join(path.dirname(banco), "segredo-sessao"))).toBe(false);
  });
});
