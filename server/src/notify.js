// Simüle bildirim: gerçek SMS/e-posta gönderilmez, notification_logs tablosuna yazılır.
const templates = {
  created: 'rezervasyonunuz alındı, onay bekliyor.',
  confirmed: 'rezervasyonunuz onaylandı.',
  rescheduled: 'rezervasyonunuzun saati güncellendi.',
  cancelled: 'rezervasyonunuz iptal edildi.',
  completed: 'ziyaretiniz için teşekkür ederiz.',
  no_show: 'rezervasyonunuza gelinmedi olarak işaretlendi.',
};

const trDate = (ts) => {
  const [d, t] = ts.split(' ');
  const [y, m, day] = d.split('-');
  return `${day}.${m}.${y} ${t.slice(0, 5)}`;
};

/** Aynı transaction içinde (client ile) bildirim kaydı ekler. */
export async function logNotification(client, reservationId, type) {
  const { rows: [r] } = await client.query(
    `SELECT r.start_at, u.full_name, t.table_no
       FROM reservations r
       JOIN users u ON u.id = r.user_id
       JOIN dining_tables t ON t.id = r.table_id
      WHERE r.id = $1`,
    [reservationId],
  );
  const message = `Sayın ${r.full_name}, ${r.table_no} numaralı masa için ${trDate(r.start_at)} ${templates[type]}`;
  await client.query(
    'INSERT INTO notification_logs (reservation_id, type, message) VALUES ($1, $2, $3)',
    [reservationId, type, message],
  );
}
