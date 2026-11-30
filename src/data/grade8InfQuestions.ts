import { Question } from '../types/cbt';

// =========================================================================
// INFORMATIKA KELAS VIII - PENILAIAN AKHIR SEMESTER GANJIL (PAS)
// Sumber: SOAL ULANGAN SEMESTER GANJIL INFORMATIKA KELAS 8.pdf (40 Soal Verbatim)
// Catatan: Dokumen PDF memuat 30 soal awal (1-30) dan 10 soal tambahan (bernomor ulang 21-30);
// seluruh 40 butir soal dipertahankan secara utuh (1-40) beserta 4 gambar aslinya.
// =========================================================================
export const INF_KELAS_8_QUESTIONS: Question[] = [
  {
    id: 'inf-viii-1',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 1,
    type: 'pg',
    prompt:
      'Bacalah teks berikut:\n“Data adalah fakta atau angka yang dikumpulkan dari berbagai sumber. Komputer menyimpan data dalam bentuk angka 0 dan 1.”\nKenapa komputer menggunakan angka 0 dan 1 untuk menyimpan data?',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Karena mudah dipahami manusia' },
      { id: 'B', text: 'Karena komputer hanya mengenali sinyal listrik on/off' },
      { id: 'C', text: 'Karena tidak butuh memori' },
      { id: 'D', text: 'Karena tampilannya lebih menarik' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-viii-2',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 2,
    type: 'pg',
    prompt: 'Gambar:\nPerangkat pada gambar digunakan untuk….',
    imageUrl: '/images/soal/informatika_kelas8_no2.png',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Mengetik' },
      { id: 'B', text: 'Memutar video' },
      { id: 'C', text: 'Menyimpan file' },
      { id: 'D', text: 'Mencetak dokumen' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-viii-3',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 3,
    type: 'pg',
    prompt:
      'Rani membuka aplikasi, Internet, dan memainkan video. Bagian komputer yang bekerja paling keras untuk memproses perintah adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Keyboard' },
      { id: 'B', text: 'CPU' },
      { id: 'C', text: 'Speaker' },
      { id: 'D', text: 'Monitor' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-viii-4',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 4,
    type: 'pg',
    prompt: 'Gambar: Monitor menampilkan video\nPerangkat tersebut termasuk….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Input' },
      { id: 'B', text: 'Output' },
      { id: 'C', text: 'Penyimpanan' },
      { id: 'D', text: 'Pengolah' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-viii-5',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 5,
    type: 'pg',
    prompt:
      'Bacalah kutipan:\n“RAM menyimpan data sementara ketika komputer digunakan.”\nRAM berguna ketika….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Komputer dimatikan' },
      { id: 'B', text: 'Komputer sedang dipakai' },
      { id: 'C', text: 'Komputer disimpan' },
      { id: 'D', text: 'Komputer tidur' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-viii-6',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 6,
    type: 'pg_kompleks',
    prompt: 'Manakah yang termasuk perangkat input? PILIH LEBIH DARI 1 JAWABAN',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: 'Mouse' },
      { id: 'B', text: 'Printer' },
      { id: 'C', text: 'Keyboard' },
      { id: 'D', text: 'Scanner' }
    ],
    correctAnswers: ['A', 'C', 'D']
  },
  {
    id: 'inf-viii-7',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 7,
    type: 'pg',
    prompt: 'Gambar:\nFungsi alat tersebut adalah….',
    imageUrl: '/images/soal/informatika_kelas8_no7.jpg',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Mencetak dokumen' },
      { id: 'B', text: 'Menyebarkan WiFi' },
      { id: 'C', text: 'Menyimpan file' },
      { id: 'D', text: 'Memutar musik' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-viii-8',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 8,
    type: 'pg_kompleks',
    prompt:
      'Andi ingin mengirim dan nerima foto ke gurunya melalui email. Proses tersebut disebut…. PILIH LEBIH DARI 1 JAWABAN',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: 'Download' },
      { id: 'B', text: 'Upload' },
      { id: 'C', text: 'Copy' },
      { id: 'D', text: 'Save' }
    ],
    correctAnswers: ['A', 'B']
  },
  {
    id: 'inf-viii-9',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 9,
    type: 'pg',
    prompt: 'WiFi termasuk media transmisi….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Kabel' },
      { id: 'B', text: 'Nirkabel' },
      { id: 'C', text: 'Cahaya' },
      { id: 'D', text: 'Suara' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-viii-10',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 10,
    type: 'pg',
    prompt: 'Gambar:\nTopologi tersebut adalah….',
    imageUrl: '/images/soal/informatika_kelas8_no10.jpg',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Ring' },
      { id: 'B', text: 'Star' },
      { id: 'C', text: 'Bus' },
      { id: 'D', text: 'Mesh' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-viii-11',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 11,
    type: 'pg',
    prompt: 'Berikut yang termasuk etika internet adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Menghina di kolom komentar' },
      { id: 'B', text: 'Membagikan data pribadi' },
      { id: 'C', text: 'Menghormati privasi pengguna lain' },
      { id: 'D', text: 'Mengupload foto teman tanpa izin' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'inf-viii-12',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 12,
    type: 'pg',
    prompt:
      'Bacalah teks:\n“Password yang kuat melindungi akun dari orang yang tidak berhak.” Ciri password yang aman adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Menggunakan nama sendiri' },
      { id: 'B', text: 'Tinggal angka 123' },
      { id: 'C', text: 'Kombinasi huruf dan simbol' },
      { id: 'D', text: 'Sama untuk semua akun' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'inf-viii-13',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 13,
    type: 'pg',
    prompt: '“Tabel digunakan untuk menyimpan data secara rapi.” Contoh penggunaan tabel adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Mengedit gambar' },
      { id: 'B', text: 'Mencatat nilai siswa' },
      { id: 'C', text: 'Menonton video' },
      { id: 'D', text: 'Menggambar' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-viii-14',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 14,
    type: 'pg',
    prompt: 'Gambar: Diagram batang menunjukkan jumlah siswa per kelas. Diagram batang digunakan untuk….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Membandingkan data' },
      { id: 'B', text: 'Mengirim pesan' },
      { id: 'C', text: 'Mengetik laporan' },
      { id: 'D', text: 'Mengedit foto' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-viii-15',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 15,
    type: 'pg',
    prompt: 'Guru meminta siswa menampilkan data nilai menjadi grafik. Aplikasi yang paling sesuai adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Paint' },
      { id: 'B', text: 'Kamera' },
      { id: 'C', text: 'Google Sheet' },
      { id: 'D', text: 'Instagram' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'inf-viii-16',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 16,
    type: 'pg',
    prompt: 'Algoritma adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Langkah-langkah menyelesaikan masalah' },
      { id: 'B', text: 'Foto di komputer' },
      { id: 'C', text: 'Lagu' },
      { id: 'D', text: 'Gambar' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-viii-17',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 17,
    type: 'pg',
    prompt: 'Apa nama gambar tersebut….',
    imageUrl: '/images/soal/informatika_kelas8_no17.jpg',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Input' },
      { id: 'B', text: 'cpu' },
      { id: 'C', text: 'Output' },
      { id: 'D', text: 'Proses' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-viii-18',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 18,
    type: 'pg',
    prompt:
      'Riko ingin membuat minuman teh. Ia mengikuti langkah-langkah:\n1. Panaskan air\n2. Masukkan teh\n3. Tambahkan gula\nKegiatan Riko adalah contoh….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Flowchart' },
      { id: 'B', text: 'Pola' },
      { id: 'C', text: 'Algoritma' },
      { id: 'D', text: 'Topologi' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'inf-viii-19',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 19,
    type: 'pg',
    prompt: 'Memecah masalah besar menjadi bagian kecil disebut….',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: 'Dekompisis' },
      { id: 'B', text: 'Penggabungan' },
      { id: 'C', text: 'Posting' },
      { id: 'D', text: 'Upload' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-viii-20',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 20,
    type: 'pg',
    prompt:
      '“Jejak digital adalah semua rekam jejak aktivitas kita di internet.”\nYang termasuk jejak digital adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Komentar di media sosial' },
      { id: 'B', text: 'Gambar di kertas' },
      { id: 'C', text: 'Buku tulis' },
      { id: 'D', text: 'Poster dinding' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-viii-21',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 21,
    type: 'pg',
    prompt: 'Cloud storage digunakan untuk….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Menyimpan data online' },
      { id: 'B', text: 'Menggambar' },
      { id: 'C', text: 'Mengirim SMS' },
      { id: 'D', text: 'Mengedit video' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-viii-22',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 22,
    type: 'pg',
    prompt: 'Aplikasi untuk mengetik dokumen adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Google Docs' },
      { id: 'B', text: 'YouTube' },
      { id: 'C', text: 'Google Maps' },
      { id: 'D', text: 'VLC' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-viii-23',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 23,
    type: 'pg',
    prompt: 'Keyboard termasuk perangkat….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Input' },
      { id: 'B', text: 'Output' },
      { id: 'C', text: 'Processing' },
      { id: 'D', text: 'Penyimpanan' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-viii-24',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 24,
    type: 'pg',
    prompt: 'Gambar: Monitor + CPU. Perangkat tersebut adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Printer' },
      { id: 'B', text: 'Komputer' },
      { id: 'C', text: 'Router' },
      { id: 'D', text: 'Modem' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-viii-25',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 25,
    type: 'pg',
    prompt: 'Data kualitatif adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Angka' },
      { id: 'B', text: 'Warna' },
      { id: 'C', text: 'Nilai ulangan' },
      { id: 'D', text: 'Jumlah siswa' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-viii-26',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 26,
    type: 'pg',
    prompt: 'Data kuantitatif adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Nama' },
      { id: 'B', text: 'Gambar' },
      { id: 'C', text: 'Angka' },
      { id: 'D', text: 'Warna' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'inf-viii-27',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 27,
    type: 'pg',
    prompt: 'Mengambil file dari internet disebut….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Download' },
      { id: 'B', text: 'Upload' },
      { id: 'C', text: 'Delete' },
      { id: 'D', text: 'Print' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-viii-28',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 28,
    type: 'pg',
    prompt: 'Yang termasuk perangkat lunak adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Windows' },
      { id: 'B', text: 'Mouse' },
      { id: 'C', text: 'Scanner' },
      { id: 'D', text: 'Kabel' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-viii-29',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 29,
    type: 'pg',
    prompt: 'Untuk menggambar diagram alur, digunakan….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Flowchart' },
      { id: 'B', text: 'Kamera' },
      { id: 'C', text: 'Musik' },
      { id: 'D', text: 'Keyboard' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-viii-30',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 30,
    type: 'pg',
    prompt: 'Data sebelum diolah disebut….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Informasi' },
      { id: 'B', text: 'Data mentah' },
      { id: 'C', text: 'File jadi' },
      { id: 'D', text: 'Output' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-viii-31',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 31,
    type: 'pg',
    prompt: 'Perbedaan utama HDD dan SSD ....',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: 'SSD umumnya lebih cepat membaca data daripada HDD' },
      { id: 'B', text: 'HDD tidak dapat menyimpan file' },
      { id: 'C', text: 'SSD hanya untuk mencetak' },
      { id: 'D', text: 'HDD hanya ada di ponsel' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-viii-32',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 32,
    type: 'pg',
    prompt: 'Webcam berfungsi untuk ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Mencetak foto' },
      { id: 'B', text: 'Mengambil gambar dan video' },
      { id: 'C', text: 'Memperbesar suara' },
      { id: 'D', text: 'Menyimpan file permanen' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-viii-33',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 33,
    type: 'pg',
    prompt: 'File Nilai.xlsx menunjukkan file ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Pengolah kata' },
      { id: 'B', text: 'Pengolah angka (spreadsheet)' },
      { id: 'C', text: 'Pengolah gambar' },
      { id: 'D', text: 'Pemutar video' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-viii-34',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 34,
    type: 'pg',
    prompt: 'Fitur Sort pada spreadsheet untuk ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Mengurutkan data kecil ke besar atau sebaliknya' },
      { id: 'B', text: 'Menghapus tabel' },
      { id: 'C', text: 'Mengganti warna latar' },
      { id: 'D', text: 'Menambah kolom otomatis' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-viii-35',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 35,
    type: 'pg',
    prompt: 'Fitur Filter pada spreadsheet untuk ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Menampilkan hanya data sesuai kriteria' },
      { id: 'B', text: 'Mengirim email' },
      { id: 'C', text: 'Mengunci komputer' },
      { id: 'D', text: 'Memperbesar huruf saja' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-viii-36',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 36,
    type: 'pg',
    prompt: 'Diagram lingkaran (pie chart) paling tepat untuk ....',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: 'Menunjukkan bagian dari keseluruhan data' },
      { id: 'B', text: 'Mengetik paragraf' },
      { id: 'C', text: 'Menyimpan password' },
      { id: 'D', text: 'Menghubungkan jaringan' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-viii-37',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 37,
    type: 'pg',
    prompt: 'Urutan perintah dengan bahasa sederhana sebelum dibuat program ....',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: 'Topologi' },
      { id: 'B', text: 'Pseudocode' },
      { id: 'C', text: 'Firewall' },
      { id: 'D', text: 'Hardware' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-viii-38',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 38,
    type: 'pg',
    prompt: 'Menemukan kesamaan pola pada jadwal piket disebut ....',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: 'Pengenalan pola (pattern recognition)' },
      { id: 'B', text: 'Penghapusan data' },
      { id: 'C', text: 'Penyimpanan awan' },
      { id: 'D', text: 'Pengiriman file' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-viii-39',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 39,
    type: 'pg',
    prompt: 'Menyederhanakan masalah dengan mengambil informasi penting disebut ....',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: 'Abstraksi' },
      { id: 'B', text: 'Penggandaan' },
      { id: 'C', text: 'Penghapusan file' },
      { id: 'D', text: 'Pemformatan' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-viii-40',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-8',
    grade: 'VIII',
    number: 40,
    type: 'pg',
    prompt: 'Email palsu yang mengaku dari bank dan meminta password ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Phishing' },
      { id: 'B', text: 'Download' },
      { id: 'C', text: 'Backup' },
      { id: 'D', text: 'Sorting' }
    ],
    correctAnswers: ['A']
  }
];
