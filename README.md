# Duty Master Sekolah Tinta

Jadual duty cikgu. Website ini statik (GitHub Pages) dan semua datanya dalam satu Google Sheet.

| Fail | Kegunaan |
|---|---|
| `index.html`, `app.js`, `style.css` | Website |
| `masuk.js` | Borang masuk admin (akaun Google sekolah, atau password Admin Master), dikongsi website duty dan Relief Class |
| `nama.js` | Kenal nama cikgu dalam senarai yang ditampal, dan jenis cuti yang dikira |
| `relief/` | App Relief Class di `/relief/` (boleh dipasang di telefon): pengganti kelas dan duty, PDF, muat naik jadual, arahan untuk satu hari (`arahan.js`). Guna Google Sheet dan cara masuk yang sama |
| `relief/tv/` | Papan relief untuk TV sekolah di `/relief/tv/`. Kemas kini sendiri setiap minit; diisi oleh Simpan relief atau PDF di Relief Class > Papan TV. `data.js` ialah format simpanannya, dan `relief/pdf.js` membaca PDF relief |
| `flowchart/` | Carta alir sistem untuk dibentangkan, di `/flowchart/`: satu skrin, tekan untuk zoom, dan animasi 3D. Ayat carta dalam `isi.js`, ayat 3D dalam `tiga.js` (`CERITA`). Tidak membaca Google Sheet, jadi ia tidak terjejas oleh mod penyelenggaraan. `three.min.mjs` ialah three.js 0.188.0 (MIT), bahagian yang digunakan sahaja |
| `masa.js` | Baca half day, time slip dan waktu tidak hadir, termasuk typo |
| `agih.js` | Agih relief ikut pusingan: semua yang lapang dapat 1 dahulu, baru ada yang dapat 2 |
| `susun.js` | Susun duty mingguan ikut semua peraturan, dan baca arahan yang ditaip dalam admin > Ubah duty. Ikut peraturan tetap dalam browser, bukan AI |
| `jadual.js` | Baca jadual waktu guru (aSc XML atau PDF), masukkan duty, dan lukis PDF |
| `config.js` | URL sambungan ke Google Sheet |
| `apps-script/Kod.gs` | Kod yang ditampal dalam Google Sheet (Extensions > Apps Script) |
| `pdf.min.mjs`, `pdf.worker.min.mjs` | PDF.js 6.5.438 (Mozilla, Apache 2.0): baca senarai cikgu tidak hadir |
| `pdf-lib.min.mjs` | pdf-lib 1.17.1 (MIT): tambah duty di atas jadual asal cikgu |
| `sw.js` | Membersihkan simpanan app lama di telefon (website duty bukan app lagi); jangan padam |

## Sambungkan Google Sheet

1. Dalam Google Sheet data: **Extensions > Apps Script**. Tampal isi `apps-script/Kod.gs`, kemudian Save.
2. **Deploy > New deployment > Web app**. Execute as: *Me*. Who has access: *Anyone*.
3. Salin URL yang berakhir dengan `/exec` ke dalam `config.js`.
4. Buka semula Google Sheet. Menu **Duty Master** digunakan untuk menetapkan password Admin Master.
5. Admin Master tambah email admin di website: **Admin > Tetapan > Email admin**.

Email jadual (Relief Class > Email cikgu) mengambil alamat daripada sheet data rasmi cikgu: isi pautan sheet itu dalam tab **Sumber Email**, sel A2.

Bila `Kod.gs` berubah: tampal kod baru, kemudian **Deploy > Manage deployments > Edit > New version**. URL kekal sama. Untuk email, buka semula Google Sheet dan tekan menu **Duty Master > Benarkan hantar email** sekali.

## Data

- Tab `Jadual`, `Guru` dan `Tetapan` ialah jadual yang cikgu nampak. Boleh diedit terus dalam Sheet; website mengemas kini dalam masa kira-kira satu minit.
- Tab `Draf ...` ialah kerja admin yang belum diterbitkan.
- Tab `Jadual Waktu`, `Relief Kelas`, `Rekod Cuti` dan `Email Guru` hanya boleh dibaca oleh admin yang sudah masuk. Alamat email diisi terus dalam Sheet dan tidak pernah dihantar ke website.
- Giliran ganti: semua orang sekali seminggu dahulu, kemudian baki paling banyak. Baki = kali dibantu (duty dan kelas) tolak kali ganti, 60 hari terakhir. Cuti bertanda "Tidak dikira" tidak masuk kiraan.
- Duty Jumaat ialah tambahan: dipaparkan, tetapi tidak dikira dalam jumlah duty atau mata. `pusing:1..3` (perempuan) dan `pusing:L1..L5` (lelaki) dalam lajur Kumpulan menandakan slot yang dipusing, dan `kira:ID*n` bilangan kali setiap cikgu sudah buat slot itu. Diurus di admin > Duty Jumaat. Program (HRT, Students Affairs) ditulis sebagai Breakfast dengan `jenis:program` dan `pic:`.
- `kecuali:ID,ID` dalam lajur Kumpulan slot Arrival ialah cikgu yang tiada giliran Arrival. Diurus di admin > Arrival. Hari yang lebih 6 waktu mengajar (ikut `Jadual Waktu`) dielakkan untuk duty dan Arrival, kecuali duty `tetap:ID`.
- Admin > **Ubah duty** (password Admin Master): muat naik jadual baru atau taip perubahan, sistem susun, semak, terbitkan. Peraturan yang ditaip disimpan dalam tab `Tetapan` sebagai `susun_arahan` (ID cikgu sahaja, tanpa sebab). "Susun Semua Duty" ikut peraturan yang sama.
- Mod penyelenggaraan: admin > Tetapan (password Admin Master), disimpan sebagai `selenggara` dalam tab `Tetapan`. Warna latarnya `selenggara_warna` (contoh `#6d28d9`; kosong = biru asal). Suisnya sahaja yang menukarnya, terus tanpa Terbitkan. Kalau admin tak dapat masuk, kosongkan nilai `selenggara` dalam tab `Tetapan`.
- `ganti|papan|tarikh` dalam tab Jadual ialah papan relief TV hari itu (nama, kelas, waktu; tanpa sebab cuti). Ia awam seperti jadual duty, dan yang lepas dibuang sendiri.
- Admin masuk dengan akaun Google sekolah (@sekolahtinta.edu.my). Google sahkan akaunnya, dan `Kod.gs` hanya benarkan email yang didaftarkan oleh Admin Master; email yang dibuang terus hilang akses. Password Admin lama berhenti sebaik admin pertama berjaya masuk dengan Google. Email yang ditanda Admin Master masuk dengan kuasa Admin Master; password Admin Master kekal sebagai simpanan (ditetapkan semula di menu Duty Master jika terlupa).
- ID klien Google khas untuk website duty (dalam `config.js` dan `Kod.gs`, mesti sama). Alamat website ini mesti ada dalam **Authorized JavaScript origins** ID itu di Google Cloud (Google Auth Platform > Clients). Kebenaran dalam Sheet: menu **Duty Master > Benarkan log masuk Google**.
- Senarai email admin disimpan dalam Script Properties, bukan dalam Sheet atau repo.
- Password tidak disimpan dalam repo atau Sheet. Hanya hash dalam Script Properties.
- Jangan masukkan nama cikgu, password atau data lain ke dalam repo ini, kerana ia Public.

## Nombor versi

Nombor di bawah website, app Relief Class dan papan TV naik sendiri pada setiap commit yang mengubah failnya (`.githooks/pre-commit`). Sekali sahaja dalam setiap clone:

```
git config core.hooksPath .githooks
```

Nombornya tiga angka dan setiap angka naik sampai 9 dahulu: V4.9.1, V4.9.2, ... V4.9.9, V5.0.0, V5.0.1.

Jangan ubah `?v=` dengan tangan. Website duty ada nombornya sendiri; Relief Class dan papan TV berkongsi satu nombor; carta alir pun ada nombornya sendiri. Nombor yang dipapar dibaca daripada alamat fail yang sedang berjalan.
