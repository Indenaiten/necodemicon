import { db } from './db.js';

export async function getProduct(id) {
  return db.query('select * from products where id = $1', [id]);
}

export async function updateProduct(id, data) {
  return db.query('update products set name = $2, price = $3 where id = $1', [id, data.name, data.price]);
}
