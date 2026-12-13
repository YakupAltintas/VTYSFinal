export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const httpError = (status, message, details) => new HttpError(status, message, details);

/** async route'lardaki hataları Express'in hata katmanına iletir. */
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const uniqueMessages = {
  users_email_key: 'Bu e-posta adresi zaten kayıtlı',
  dining_tables_table_no_key: 'Bu masa numarası zaten var',
  menu_categories_name_key: 'Bu kategori adı zaten var',
  allergens_name_key: 'Bu alerjen zaten var',
};

/** PostgreSQL hata kodlarını kullanıcıya anlamlı HTTP yanıtlarına çevirir. */
export function mapPgError(e) {
  switch (e.code) {
    case '23P01': // exclusion_violation: no_double_booking
      return httpError(409, 'Bu masa seçilen saatte dolu');
    case '23514': // check_violation: trigger (RAISE) veya CHECK kısıtı
      return e.constraint
        ? httpError(400, 'Girilen değer kurallara uymuyor', { constraint: e.constraint })
        : httpError(400, e.message); // check_reservation_rules() mesajı (Türkçe)
    case '23505':
      return httpError(409, uniqueMessages[e.constraint] || 'Bu kayıt zaten var');
    case '23503':
      return httpError(409, 'Bu kayda bağlı başka kayıtlar olduğu için işlem yapılamaz');
    case '22007':
    case '22008':
    case '22P02':
      return httpError(400, 'Geçersiz tarih, saat veya sayı');
    default:
      return null;
  }
}

export function errorHandler(err, req, res, _next) {
  const mapped = err instanceof HttpError ? err : mapPgError(err);
  if (mapped) return res.status(mapped.status).json({ error: mapped.message, details: mapped.details });
  console.error(err);
  res.status(500).json({ error: 'Sunucu hatası' });
}
