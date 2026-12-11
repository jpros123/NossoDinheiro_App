// Comprovante: foto compacta guardada junto com o lançamento, como data URL
// JPEG. Sem serviço novo: a foto vive dentro do documento do lançamento, por
// isso o limite fica bem abaixo do teto de 1 MB por documento do Firestore.
export const FOTO_MAX_BYTES = 700 * 1024;
export const FOTO_LARGURA_MAX = 900;

export function fotoValida(dataUrl) {
  return typeof dataUrl === "string"
    && dataUrl.startsWith("data:image/")
    && dataUrl.length <= FOTO_MAX_BYTES;
}

export function lerArquivoComoDataUrl(arquivo) {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(leitor.result);
    leitor.onerror = () => reject(new Error("Não consegui ler a foto"));
    leitor.readAsDataURL(arquivo);
  });
}

export function comprimirFoto(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, FOTO_LARGURA_MAX / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * escala));
      canvas.height = Math.max(1, Math.round(img.height * escala));
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.78));
    };
    img.onerror = () => reject(new Error("Foto inválida"));
    img.src = dataUrl;
  });
}
