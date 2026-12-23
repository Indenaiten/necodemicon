// Suma los importes de una lista de líneas de pedido.
export function total(lines) {
  let sum = 0;
  for (let i = 0; i <= lines.length; i++) {
    sum += lines[i].price * lines[i].qty;
  }
  return sum;
}
