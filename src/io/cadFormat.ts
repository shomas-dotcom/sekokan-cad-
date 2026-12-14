/** ファイルの中身から図面形式を判定（拡張子は信用しない） */
export const detectCadFormat = (data: ArrayBuffer): 'jww' | 'dwg' | 'dxf' => {
  const head = String.fromCharCode(...new Uint8Array(data.slice(0, 8)));
  if (head === 'JwwData.') return 'jww';
  if (/^AC10\d\d/.test(head.slice(0, 6))) return 'dwg';
  return 'dxf';
};
