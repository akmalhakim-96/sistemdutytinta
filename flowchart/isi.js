/* Words of the flowchart. Six parts; each has cards on a grid (c = column 0-4, r = row, may be a half) and arrows between them.
   k: a = admin does it, s = the system does it by itself, c = teachers or pupils see it, t = a question.
   `more` is shown in large letters when a card is pressed. This page is public: no names of teachers, no emails. */
"use strict";
window.ISI = [
  {
    nama: "Jadual guru",
    bila: "Bila ada jadual baru",
    ringkas: "Muat naik jadual, sistem terus baca.",
    ikon: '<rect x="6" y="9" width="52" height="46" rx="6"/><path d="M6 22h52M23 22v33M41 22v33M6 38h52"/><path class="isi" d="M25 24h14v12H25zM43 40h13v9a4 4 0 0 1-4 4h-9z"/>',
    kad: [
      { c: 0, r: 0, k: "a", t: "Muat naik jadual", b: "PDF atau XML dari aSc, di Admin > Ubah duty", more: "Fail yang sama macam yang selalu dicetak: satu muka untuk seorang cikgu." },
      { c: 1, r: 0, k: "s", t: "Baca jadual", b: "Kelas dan waktu setiap cikgu, nama dipadankan", more: "Sistem baca sendiri siapa mengajar apa, hari apa dan pukul berapa. Tak perlu taip satu-satu." },
      { c: 2, r: 0, k: "t", t: "Semua nama dikenali?", more: "Nama dalam jadual dibandingkan dengan senarai cikgu. Kalau tak pasti, sistem tanya dan bukan main teka." },
      { c: 3, r: 0, k: "s", t: "Jadual sedia", b: "Sistem tahu bila cikgu mengajar dan bila lapang", more: "Inilah asas semuanya. Duty dan relief hanya diberi pada waktu cikgu itu lapang." },
      { c: 4, r: 0, k: "s", t: "Google Sheet", b: "Semua jadual disimpan untuk duty, relief dan email", more: "Semua data duduk dalam satu Google Sheet milik sekolah." },
      { c: 2, r: 1, k: "a", t: "Pilih nama betul", b: "Sekali sahaja", more: "Admin pilih nama yang betul, kemudian jadual terus sedia." }
    ],
    garis: [[0, 1], [1, 2], [2, 3, "Ya"], [3, 4], [2, 5, "Tidak"], [5, 3]],
    nota: [[0, 1.1, 2, "Muat naik di Relief Class pun boleh, tetapi itu hanya tukar jadual. Duty tidak disusun semula."]]
  },
  {
    nama: "Duty Master",
    bila: "Selepas jadual masuk",
    ringkas: "Duty disusun adil, admin semak, terbit.",
    ikon: '<path class="isi" d="M8 12h14v10H8zM25 26h14v10H25zM42 40h14v10H42z"/><rect x="8" y="12" width="14" height="10" rx="2"/><rect x="25" y="12" width="14" height="10" rx="2"/><rect x="42" y="12" width="14" height="10" rx="2"/><rect x="8" y="26" width="14" height="10" rx="2"/><rect x="25" y="26" width="14" height="10" rx="2"/><rect x="42" y="26" width="14" height="10" rx="2"/><rect x="8" y="40" width="14" height="10" rx="2"/><rect x="25" y="40" width="14" height="10" rx="2"/><rect x="42" y="40" width="14" height="10" rx="2"/>',
    kad: [
      { c: 0, r: 0, k: "s", t: "Susun duty", b: "Ikut semua peraturan, tak bertembung dengan kelas", more: "Beban 4 hingga 6 seorang: Dismissal dikira 2, duty lain 1. Paling banyak 4 duty." },
      { c: 1, r: 0, k: "a", t: "Semak susunan", b: "Siapa berubah dan beban setiap cikgu", more: "Belum ada apa-apa yang berubah di website. Cikgu hanya nampak selepas diterbitkan." },
      { c: 2, r: 0, k: "t", t: "Setuju?", more: "Kalau belum puas hati, ubah dan susun semula berapa kali pun." },
      { c: 3, r: 0, k: "a", t: "Terbitkan", b: "Satu tekan, dengan kuasa Admin Master", more: "Satu tekan, duty baru terus hidup. Hanya Admin Master boleh buat." },
      { c: 4, r: 0, k: "c", t: "Duty di website", b: "duty.sekolahtinta.my, semua cikgu nampak", more: "Cikgu buka di telefon, iPad atau laptop. Duty yang sedang berjalan ada di atas sekali." },
      { c: 2, r: 1, k: "a", t: "Taip perubahan", b: "“TC ... jangan duty Rabu”", more: "Taip macam biasa bercakap. Sistem simpan sebagai peraturan dan ikut setiap kali menyusun." },
      { c: 3, r: 1, k: "s", t: "Arrival setahun", b: "Digilir adil, langkau cuti sekolah", more: "Giliran Arrival disusun untuk setahun. Bila ada cuti mengejut, giliran dianjak." },
      { c: 4, r: 1, k: "c", t: "Arrival minggu ini", b: "Cikgu nampak giliran seminggu", more: "Cikgu nampak minggu ini sahaja. Admin boleh tengok beberapa bulan ke depan." }
    ],
    garis: [[0, 1], [1, 2], [2, 3, "Ya"], [3, 4], [2, 5, "Tidak"], [5, 0], [6, 7]],
    nota: [[0, 2.01, 5, "<b>Peraturan utama:</b> hari yang lebih 6 waktu mengajar, tiada duty. Name Taker cikgu lelaki sahaja. Duty tetap tidak diusik."]]
  },
  {
    nama: "Hantar kepada cikgu",
    bila: "Bila admin tekan",
    ringkas: "Email jadual dan WhatsApp duty.",
    ikon: '<rect x="5" y="14" width="42" height="32" rx="5"/><path d="M6 18l20 16 20-16"/><path class="isi" d="M36 34h22v16H46l-7 7v-7h-3z"/><path d="M36 34h22v16H46l-7 7v-7h-3z"/>',
    kad: [
      { c: 0, r: 0, k: "a", t: "Email: pilih cikgu", b: "Semua cikgu, atau seorang sahaja", more: "Dalam Relief Class, tab Email cikgu." },
      { c: 1, r: 0, k: "a", t: "Sign dan hantar", b: "Tandatangan dalam kotak, tekan Hantar", more: "Tandatangan masuk dalam surat email setiap cikgu." },
      { c: 2, r: 0, k: "s", t: "Buat PDF", b: "Jadual asal cikgu, dicampur dengan dutynya", more: "Jadual asal kekal sebijik. Duty dimasukkan ke dalamnya, dengan tarikh dan nombor versi." },
      { c: 3, r: 0, k: "s", t: "Hantar satu-satu", b: "Ikut email dalam data rasmi cikgu", more: "Setiap cikgu dapat email yang berasingan. Tiada siapa nampak jadual orang lain dalam emailnya." },
      { c: 4, r: 0, k: "c", t: "Cikgu dapat email", b: "Surat dan PDF jadual sendiri", more: "Satu PDF lengkap: kelas dan duty dalam satu jadual." },
      { c: 0, r: 1, k: "a", t: "WhatsApp", b: "Duty satu hari, atau Arrival seminggu", more: "Butang ini hanya nampak bila admin sudah log masuk." },
      { c: 1, r: 1, k: "s", t: "Sediakan mesej", b: "Duty dalam ayat, Arrival dalam gambar", more: "Mesej siap ditulis. Tak perlu salin atau taip apa-apa." },
      { c: 2, r: 1, k: "a", t: "Pilih group, Send", b: "WhatsApp terbuka di telefon admin", more: "Admin pilih group sendiri, jadi tiada mesej terhantar tanpa sengaja." },
      { c: 3, r: 1, k: "c", t: "Cikgu baca", b: "Dalam group WhatsApp cikgu", more: "Nama, masa dan tempat, terus jelas." },
      { c: 4, r: 1, k: "c", t: "Google Calendar", b: "Cikgu tekan Sync di website", more: "Cikgu cari namanya di website, tekan Sync, dan duty masuk ke kalendar telefonnya." }
    ],
    garis: [[0, 1], [1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [7, 8]],
    nota: []
  },
  {
    nama: "Cikgu tidak hadir",
    bila: "Dalam app Relief Class",
    ringkas: "Sistem cari pengganti kelas dan duty.",
    ikon: '<circle cx="21" cy="20" r="9"/><path d="M6 52c0-10 6-17 15-17s15 7 15 17" stroke-dasharray="5 5"/><circle class="isi" cx="45" cy="24" r="8"/><path class="isi" d="M32 54c0-9 5-16 13-16s13 7 13 16z"/><circle cx="45" cy="24" r="8"/><path d="M32 54c0-9 5-16 13-16s13 7 13 16z"/>',
    kad: [
      { c: 0, r: 0.5, k: "a", t: "Tampal senarai", b: "Terus dari WhatsApp, atau pilih nama", more: "Salin senarai cikgu tidak hadir dari WhatsApp, tampal, siap." },
      { c: 1, r: 0.5, k: "s", t: "Baca senarai", b: "Nama, sebab dan waktu: MC, half day, time slip", more: "Half day dan time slip difahami: cikgu hanya dikira tiada pada waktu itu. Typo pun sistem cuba baca." },
      { c: 2, r: 0, k: "t", t: "Ada kelas waktu itu?", more: "Sistem semak jadual cikgu itu. Kalau tiada kelas, tiada apa perlu diganti." },
      { c: 2, r: 1, k: "t", t: "Ada duty waktu itu?", more: "Duty hari itu disemak sekali, termasuk Arrival." },
      { c: 3, r: 0, k: "s", t: "Ganti relief kelas", b: "Cari yang lapang. STEM: tak perlu jika seorang lagi ada", more: "Hanya cikgu yang tiada kelas dan tiada duty pada waktu itu boleh dipilih." },
      { c: 3, r: 1, k: "s", t: "Ganti duty", b: "Cari yang lapang. Name Taker diganti lelaki", more: "Pengganti tidak akan bertembung dengan kelasnya sendiri." },
      { c: 4, r: 0.5, k: "s", t: "Bahagi adil", b: "Semua yang lapang dapat 1 dahulu, baru ada yang dapat 2", more: "Yang paling kurang kelas hari itu didahulukan. Kalau sama, yang paling kurang relief dalam 60 hari lepas." }
    ],
    garis: [[0, 1], [1, 2], [1, 3], [2, 4, "Ya"], [3, 5, "Ya"], [4, 6], [5, 6]],
    nota: [[0, 2.01, 5, "Kalau tiada kelas dan tiada duty waktu itu, tiada apa perlu diganti."]]
  },
  {
    nama: "Relief masuk",
    bila: "Apa jadi selepas Simpan",
    ringkas: "Sekali Simpan, semua tempat berubah.",
    ikon: '<rect class="isi" x="22" y="6" width="20" height="16" rx="4"/><rect x="22" y="6" width="20" height="16" rx="4"/><path d="M32 22v12M12 44V34h40v10M32 34v10"/><rect x="4" y="44" width="16" height="13" rx="3"/><rect x="24" y="44" width="16" height="13" rx="3"/><rect x="44" y="44" width="16" height="13" rx="3"/>',
    kad: [
      { c: 0, r: 0, k: "a", t: "Semak dan tukar", b: "Ubah pengganti jika perlu, atau beri arahan", more: "Contoh arahan: gabung dua kelas, batalkan kelas, atau jangan bagi relief kepada seseorang." },
      { c: 1, r: 0, k: "a", t: "Simpan relief", b: "Belum disimpan, belum keluar di mana-mana", more: "Satu butang. Tersilap? Betulkan, kemudian tekan Simpan sekali lagi." },
      { c: 2, r: 0, k: "s", t: "Rekod disimpan", b: "Cuti, relief kelas dan duty ganti", more: "Semuanya masuk ke Google Sheet yang sama." },
      { c: 0, r: 1, k: "c", t: "Duty ganti", b: "Nama pengganti terus keluar di website duty", more: "Cikgu ganti nampak dutynya untuk hari itu di website." },
      { c: 1, r: 1, k: "a", t: "Relief kelas", b: "Tekan WhatsApp, PDF relief masuk group", more: "Sistem tidak menghantar mesej sendiri. Cikgu ganti tahu kelasnya bila admin hantar PDF ke group." },
      { c: 2, r: 1, k: "s", t: "Cikgu tidak hadir", b: "Cuti direkod dan dikira dalam giliran ganti", more: "Jadi giliran ganti kekal adil untuk semua." },
      { c: 3, r: 1, k: "s", t: "Papan TV", b: "Kelas relief terus dihantar ke TV", more: "TV semak data setiap minit dan bertukar sendiri. Tiada siapa perlu sentuh TV." }
    ],
    garis: [[0, 1], [1, 2], [2, 3], [2, 4], [2, 5], [2, 6]],
    nota: [[3, 0.15, 2, "<b>Ingat:</b> sistem tidak menghantar mesej sendiri. Cikgu ganti tahu kelasnya bila admin hantar WhatsApp."]]
  },
  {
    nama: "Papan TV",
    bila: "Langkah terakhir",
    ringkas: "Murid nampak siapa cikgu ganti.",
    ikon: '<rect x="5" y="9" width="54" height="36" rx="5"/><path d="M22 55h20M32 45v10"/><path class="isi" d="M11 16h12v22H11zM26 16h12v22H26zM41 16h12v22H41z"/>',
    tv: true,
    kad: [
      { c: 0, r: 0, w: 2, k: "c", t: "Murid cari kelas mereka", b: "Kelas, waktu, subjek dan cikgu ganti. Sekarang (Now) dan seterusnya (Next)", more: "Tulisan besar, boleh dibaca dari jauh. Satu kad untuk satu kelas." },
      { c: 0, r: 1, w: 2, k: "s", t: "Bertukar sendiri", b: "Kelas yang tamat akan hilang. Lepas 4:30 petang, relief hari berikutnya pula", more: "Relief hari berikutnya keluar jika sudah disimpan." },
      { c: 0, r: 2, w: 2, k: "s", t: "Tidak ditunjuk di TV", b: "Nama cikgu yang tidak hadir, sebab cuti dan duty", more: "Papan ini dibaca murid, jadi perkara peribadi cikgu tidak keluar." }
    ],
    garis: [],
    nota: []
  }
];
