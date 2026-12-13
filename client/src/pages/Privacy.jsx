import { BRAND } from '../ui.jsx';

export default function Privacy() {
  return (
    <div className="container" style={{ maxWidth: 760, padding: '40px 20px 64px' }}>
      <div className="card" style={{ padding: 32, lineHeight: 1.7 }}>
        <h1>Gizlilik Politikası</h1>
        <p className="muted">Son güncelleme: 13 Aralık 2026</p>
        <p>
          {BRAND}, Web Veritabanı Uygulamaları dersi kapsamında hazırlanmış bir öğrenci projesidir.
          Bu sayfa, uygulamanın hangi bilgileri neden kullandığını açıklar.
        </p>
        <h2>Toplanan bilgiler</h2>
        <ul>
          <li>Hesap bilgileri: ad soyad, e-posta adresi ve isteğe bağlı telefon numarası.</li>
          <li>Rezervasyon bilgileri: tarih, saat, kişi sayısı, masa ve notlarınız.</li>
          <li>
            Google ile giriş yaparsanız Google'dan yalnızca adınız ve doğrulanmış e-posta adresiniz alınır.
            Google şifrenize, kişilerinize veya başka verilerinize erişilmez.
          </li>
        </ul>
        <h2>Kullanım amacı</h2>
        <p>
          Bilgiler yalnızca hesabınızı oluşturmak, giriş yapmanızı sağlamak ve rezervasyonlarınızı yönetmek için kullanılır.
          Üçüncü kişilerle paylaşılmaz, satılmaz ve reklam amacıyla kullanılmaz.
        </p>
        <h2>Saklama ve güvenlik</h2>
        <p>
          Veriler PostgreSQL veritabanında saklanır. Şifreler geri döndürülemez şekilde (bcrypt) özetlenir,
          oturumlar güvenli çerezlerle yönetilir.
        </p>
        <h2>Haklarınız</h2>
        <p>
          Hesabınızın ve verilerinizin silinmesini istiyorsanız proje ekibine (Yakup Altintaş, Muhammed Eren Özdemir)
          başvurabilirsiniz; talebiniz üzerine tüm kayıtlarınız silinir.
        </p>
      </div>
    </div>
  );
}
