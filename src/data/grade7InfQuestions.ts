import { Question } from '../types/cbt';

// =========================================================================
// INFORMATIKA KELAS VII - PENILAIAN AKHIR SEMESTER GANJIL (PAS)
// Sumber: SOAL ULANGAN SEMESTER GANJIL INFORMATIKA KELAS 7.pdf (30 Soal Verbatim)
// =========================================================================
export const INF_KELAS_7_QUESTIONS: Question[] = [
  {
    id: 'inf-vii-1',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 1,
    type: 'pg',
    prompt: 'Yang termasuk perangkat input adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Monitor' },
      { id: 'B', text: 'Keyboard' },
      { id: 'C', text: 'Printer' },
      { id: 'D', text: 'Speaker' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-vii-2',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 2,
    type: 'pg_kompleks',
    prompt: '(Pilihan lebih dari satu)\nPerangkat yang termasuk hardware adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Mouse' },
      { id: 'B', text: 'Windows' },
      { id: 'C', text: 'CPU' },
      { id: 'D', text: 'Word' }
    ],
    correctAnswers: ['A', 'C']
  },
  {
    id: 'inf-vii-3',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 3,
    type: 'pg',
    prompt: 'Bagian komputer yang berfungsi menampilkan gambar adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Speaker' },
      { id: 'B', text: 'Monitor' },
      { id: 'C', text: 'Mouse' },
      { id: 'D', text: 'CPU' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-vii-4',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 4,
    type: 'pg',
    prompt: 'RAM digunakan untuk….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Menyimpan data sementara' },
      { id: 'B', text: 'Menyimpan data permanen' },
      { id: 'C', text: 'Mencetak dokumen' },
      { id: 'D', text: 'Memutar video' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-vii-5',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 5,
    type: 'pg',
    prompt: 'Gambar: Perangkat kecil colok–cabut berbentuk mini yang menyimpan file.\nNama perangkat tersebut adalah….',
    imageUrl: '/images/soal/informatika_kelas7_no5.png',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Mouse' },
      { id: 'B', text: 'Flashdisk' },
      { id: 'C', text: 'CPU' },
      { id: 'D', text: 'Modem' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-vii-6',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 6,
    type: 'pg',
    prompt: 'Sistem komputer terdiri dari….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Hardware, software, brainware' },
      { id: 'B', text: 'RAM, CPU, monitor' },
      { id: 'C', text: 'Input, kabel, listrik' },
      { id: 'D', text: 'Modem, router, printer' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-vii-7',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 7,
    type: 'pg',
    prompt:
      'Cocokkan perangkat dengan fungsinya:\n1. Speaker\n2. Scanner\n3. Printer\n\nA. Mencetak dokumen\nB. Mengambil gambar ke komputer\nC. Mengeluarkan suara\n\nJawaban:',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: '1–C, 2–B, 3–A' },
      { id: 'B', text: '1–A, 2–C, 3–B' },
      { id: 'C', text: '1–B, 2–A, 3–C' },
      { id: 'D', text: '1–C, 2–A, 3–B' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-vii-8',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 8,
    type: 'pg',
    prompt: 'Ani ingin mengedit foto. Perangkat output yang ia butuhkan adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Proyektor' },
      { id: 'B', text: 'Printer' },
      { id: 'C', text: 'Monitor' },
      { id: 'D', text: 'Speaker' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'inf-vii-9',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 9,
    type: 'pg',
    prompt: 'WiFi termasuk jaringan….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Kabel' },
      { id: 'B', text: 'Satelit' },
      { id: 'C', text: 'Nirkabel' },
      { id: 'D', text: 'Gelombang laut' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'inf-vii-10',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 10,
    type: 'pg',
    prompt: 'Modem berfungsi untuk….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Mencetak' },
      { id: 'B', text: 'Menghubungkan komputer ke internet' },
      { id: 'C', text: 'Mengedit video' },
      { id: 'D', text: 'Mengetik dokumen' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-vii-11',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 11,
    type: 'pg_kompleks',
    prompt: '(Pilihan lebih dari satu)\nYang termasuk jaringan nirkabel adalah….',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: 'Bluetooth' },
      { id: 'B', text: 'Kabel LAN' },
      { id: 'C', text: 'WiFi' },
      { id: 'D', text: 'Fiber Optik' }
    ],
    correctAnswers: ['A', 'C']
  },
  {
    id: 'inf-vii-12',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 12,
    type: 'pg',
    prompt: 'Proses mengambil file dari internet disebut….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Upload' },
      { id: 'B', text: 'Download' },
      { id: 'C', text: 'Import' },
      { id: 'D', text: 'Save' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-vii-13',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 13,
    type: 'pg',
    prompt: 'Password yang aman ditandai dengan….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: '12345' },
      { id: 'B', text: 'Nama sendiri' },
      { id: 'C', text: 'Kombinasi huruf, angka, simbol' },
      { id: 'D', text: 'Tanggal lahir' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'inf-vii-14',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 14,
    type: 'pg',
    prompt: 'Budi melihat akun temannya sudah login di komputer sekolah. Sikap Budi yang benar adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Membuka file temannya' },
      { id: 'B', text: 'Mengganti password' },
      { id: 'C', text: 'Logout dari akun temannya' },
      { id: 'D', text: 'Mengirim pesan iseng' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'inf-vii-15',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 15,
    type: 'pg',
    prompt: 'Jejak digital adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Foto dalam album rumah' },
      { id: 'B', text: 'Semua aktivitas yang terekam di internet' },
      { id: 'C', text: 'Gambar di kertas' },
      { id: 'D', text: 'Buku harian' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-vii-16',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 16,
    type: 'pg',
    prompt: 'Algoritma adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Musik' },
      { id: 'B', text: 'Gambar' },
      { id: 'C', text: 'Langkah-langkah menyelesaikan masalah' },
      { id: 'D', text: 'Cloud' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'inf-vii-17',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 17,
    type: 'pg',
    prompt: 'Contoh algoritma dalam kehidupan sehari-hari adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Memasak mi instan mengikuti langkah' },
      { id: 'B', text: 'Berjalan tanpa arah' },
      { id: 'C', text: 'Menggambar bebas' },
      { id: 'D', text: 'Memilih warna baju' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-vii-18',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 18,
    type: 'pg_kompleks',
    prompt: '(Pilihan lebih dari satu). Manakah yang termasuk langkah-langkah algoritma?',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: 'Urut' },
      { id: 'B', text: 'Jelas' },
      { id: 'C', text: 'Acak' },
      { id: 'D', text: 'Tidak beraturan' }
    ],
    correctAnswers: ['A', 'B']
  },
  {
    id: 'inf-vii-19',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 19,
    type: 'pg',
    prompt:
      'Cocokkan jenis data dengan contohnya:\n1. Kualitatif\n2. Kuantitatif\n\nA. 165 cm\nB. Rambut hitam\n\nPilihan:',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: '1–A, 2–B' },
      { id: 'B', text: '1–B, 2–A' },
      { id: 'C', text: '2–A saja' },
      { id: 'D', text: '1–B saja' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-vii-20',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 20,
    type: 'pg',
    prompt: 'Perangkat penyimpanan adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Flashdisk' },
      { id: 'B', text: 'Speaker' },
      { id: 'C', text: 'Proyektor' },
      { id: 'D', text: 'Mouse' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-vii-21',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 21,
    type: 'pg',
    prompt: 'Ikon Recycle Bin berfungsi untuk ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Menyimpan foto permanen' },
      { id: 'B', text: 'Menampung file yang baru dihapus' },
      { id: 'C', text: 'Menghubungkan ke internet' },
      { id: 'D', text: 'Mempercepat komputer' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-vii-22',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 22,
    type: 'pg',
    prompt: 'Folder berfungsi untuk ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Menghapus semua file' },
      { id: 'B', text: 'Mengelompokkan file agar mudah dicari' },
      { id: 'C', text: 'Menambah kapasitas harddisk' },
      { id: 'D', text: 'Mengunci layar' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-vii-23',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 23,
    type: 'pg',
    prompt: 'File Tugas.docx, bagian .docx menunjukkan ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Nama pemilik' },
      { id: 'B', text: 'Ukuran file' },
      { id: 'C', text: 'Jenis/format file dokumen' },
      { id: 'D', text: 'Tanggal pembuatan' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'inf-vii-24',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 24,
    type: 'pg',
    prompt: 'Langkah benar sebelum mematikan komputer ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Cabut kabel listrik' },
      { id: 'B', text: 'Tutup aplikasi lalu pilih Shut down' },
      { id: 'C', text: 'Tekan tombol monitor saja' },
      { id: 'D', text: 'Biarkan menyala semalaman' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-vii-25',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 25,
    type: 'pg',
    prompt: 'Touchpad pada laptop pengganti ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Keyboard' },
      { id: 'B', text: 'Monitor' },
      { id: 'C', text: 'Mouse' },
      { id: 'D', text: 'Speaker' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'inf-vii-26',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 26,
    type: 'pg',
    prompt: 'Aplikasi untuk membuka situs web disebut ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Kalkulator' },
      { id: 'B', text: 'Peramban (browser)' },
      { id: 'C', text: 'Pemutar musik' },
      { id: 'D', text: 'Pengolah kata' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-vii-27',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 27,
    type: 'pg',
    prompt: 'Layanan untuk mencari informasi pelajaran di internet ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Mesin pencari (search engine)' },
      { id: 'B', text: 'Pengolah angka' },
      { id: 'C', text: 'Pengolah gambar' },
      { id: 'D', text: 'Pemutar video offline' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-vii-28',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 28,
    type: 'pg',
    prompt: 'Menerima pesan berantai yang belum jelas kebenarannya, sikap tepat ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Langsung bagikan' },
      { id: 'B', text: 'Periksa kebenarannya sebelum membagikan' },
      { id: 'C', text: 'Tambah-tambah isi pesan' },
      { id: 'D', text: 'Kirim ke guru tanpa dibaca' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-vii-29',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 29,
    type: 'pg',
    prompt: 'Tombol untuk mengambil gambar layar komputer ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Enter' },
      { id: 'B', text: 'Print Screen' },
      { id: 'C', text: 'Caps Lock' },
      { id: 'D', text: 'Tab' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-vii-30',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-1',
    grade: 'VII',
    number: 30,
    type: 'pg',
    prompt: 'Simbol oval/lonjong pada flowchart untuk ....',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: 'Menghitung data' },
      { id: 'B', text: 'Menunjukkan awal dan akhir proses' },
      { id: 'C', text: 'Menyimpan file' },
      { id: 'D', text: 'Menghubungkan ke internet' }
    ],
    correctAnswers: ['B']
  }
];
