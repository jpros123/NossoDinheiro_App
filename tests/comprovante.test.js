import test from "node:test";
import assert from "node:assert/strict";
import { fotoValida, FOTO_MAX_BYTES } from "../js/comprovante.js";

test("fotoValida aceita data URL de imagem dentro do limite", () => {
  assert.equal(fotoValida("data:image/jpeg;base64,/9j/abc"), true);
  assert.equal(fotoValida("data:image/png;base64,abc"), true);
});

test("fotoValida rejeita o que não é imagem, não é texto ou passa do limite", () => {
  assert.equal(fotoValida("data:text/plain;base64,abc"), false);
  assert.equal(fotoValida("https://exemplo.com/foto.jpg"), false);
  assert.equal(fotoValida(null), false);
  assert.equal(fotoValida(123), false);
  assert.equal(fotoValida("data:image/jpeg;base64," + "a".repeat(FOTO_MAX_BYTES)), false);
});
