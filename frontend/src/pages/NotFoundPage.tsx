import { Link } from "react-router-dom";
import { Compass } from "lucide-react";

export const NotFoundPage = () => (
  <div className="panel-state">
    <Compass size={26} />
    <h2>Halaman tidak ditemukan</h2>
    <p>Alamat ini tidak tersedia di Affiliate Video Studio.</p>
    <Link className="btn btn-primary btn-md" to="/">
      Kembali ke daftar proyek
    </Link>
  </div>
);
