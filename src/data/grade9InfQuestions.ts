import { Question } from '../types/cbt';

// =========================================================================
// INFORMATIKA KELAS IX - PENILAIAN AKHIR SEMESTER GANJIL (PAS)
// Sumber: SOAL ULANGAN SEMESTER GANJIL INFORMATIKA KELAS 9.pdf (31 Soal Verbatim)
// Catatan: Butir "Simbol '=' pada spreadsheet" di bawah No. 25 dipisah menjadi No. 26
// sesuai tabel kunci jawaban resmi halaman 4 (No. 1 - 31).
// =========================================================================
export const INF_KELAS_9_QUESTIONS: Question[] = [
  {
    id: 'inf-ix-1',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 1,
    type: 'pg',
    prompt:
      'Riko ingin membeli komputer untuk tugas sekolah. Ia membutuhkan perangkat yang bisa mengolah data dengan cepat. Komponen yang paling menentukan kemampuan komputer mengolah data adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'RAM' },
      { id: 'B', text: 'CPU' },
      { id: 'C', text: 'Monitor' },
      { id: 'D', text: 'Keyboard' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-ix-2',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 2,
    type: 'pg',
    prompt: 'Perangkat yang berfungsi memasukkan data berupa gambar ke komputer adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Mouse' },
      { id: 'B', text: 'Scanner' },
      { id: 'C', text: 'Speaker' },
      { id: 'D', text: 'Printer' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-ix-3',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 3,
    type: 'pg',
    prompt: 'Saat menyalakan komputer, perangkat yang menampilkan informasi visual adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'CPU' },
      { id: 'B', text: 'Keyboard' },
      { id: 'C', text: 'Monitor' },
      { id: 'D', text: 'Flashdisk' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'inf-ix-4',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 4,
    type: 'pg',
    prompt: 'Komponen komputer yang disebut “otak” komputer adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Harddisk' },
      { id: 'B', text: 'CPU' },
      { id: 'C', text: 'Motherboard' },
      { id: 'D', text: 'RAM' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-ix-5',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 5,
    type: 'pg',
    prompt: 'Gambar:\nBagian yang ditunjuk gambar tersebut adalah…',
    imageUrl: '/images/soal/informatika_kelas9_no5.png',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Printer' },
      { id: 'B', text: 'CPU' },
      { id: 'C', text: 'Modem' },
      { id: 'D', text: 'Router' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-ix-6',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 6,
    type: 'pg',
    prompt: 'Brainware adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Perangkat keras' },
      { id: 'B', text: 'Perangkat lunak' },
      { id: 'C', text: 'Orang yang mengoperasikan komputer' },
      { id: 'D', text: 'Jaringan internet' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'inf-ix-7',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 7,
    type: 'pg',
    prompt: 'Sistem operasi termasuk perangkat lunak….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Editing' },
      { id: 'B', text: 'Sistem' },
      { id: 'C', text: 'Game' },
      { id: 'D', text: 'Multimedia' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-ix-8',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 8,
    type: 'pg_kompleks',
    prompt: 'Manakah yang termasuk aplikasi pengolah kata? PILIH LEBIH DARI SATU',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Google Docs' },
      { id: 'B', text: 'Microsoft Word' },
      { id: 'C', text: 'BIOS' },
      { id: 'D', text: 'Windows' }
    ],
    correctAnswers: ['A', 'B']
  },
  {
    id: 'inf-ix-9',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 9,
    type: 'pg',
    prompt: 'RAM termasuk perangkat….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Penyimpanan sementara' },
      { id: 'B', text: 'Penyimpanan permanen' },
      { id: 'C', text: 'Output' },
      { id: 'D', text: 'Input' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-ix-10',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 10,
    type: 'pg',
    prompt: 'Saat laptop dinyalakan, BIOS bekerja lebih dulu. Fungsinya adalah….',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: 'Menampilkan ikon aplikasi' },
      { id: 'B', text: 'Menginisialisasi perangkat keras awal' },
      { id: 'C', text: 'Menyimpan dokumen' },
      { id: 'D', text: 'Menambah memori' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-ix-11',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 11,
    type: 'pg',
    prompt: 'Jaringan komputer dalam satu gedung termasuk kategori….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'MAN' },
      { id: 'B', text: 'WAN' },
      { id: 'C', text: 'LAN' },
      { id: 'D', text: 'PAN' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'inf-ix-12',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 12,
    type: 'pg',
    prompt: 'Fungsi utama router adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Mencetak data' },
      { id: 'B', text: 'Menghubungkan jaringan' },
      { id: 'C', text: 'Menyimpan file' },
      { id: 'D', text: 'Membersihkan virus' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-ix-13',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 13,
    type: 'pg',
    prompt:
      'Gambar: tiga komputer tersambung ke satu titik pusat (hub/switch)\nTopologi pada gambar tersebut adalah….',
    imageUrl: '/images/soal/informatika_kelas9_no13.png',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Bus' },
      { id: 'B', text: 'Star' },
      { id: 'C', text: 'Ring' },
      { id: 'D', text: 'Mesh' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-ix-14',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 14,
    type: 'pg_kompleks',
    prompt: 'Yang termasuk media transmisi nirkabel adalah….',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: 'WiFi' },
      { id: 'B', text: 'Bluetooth' },
      { id: 'C', text: 'Kabel UTP' },
      { id: 'D', text: 'Fiber Optic' }
    ],
    correctAnswers: ['A', 'B']
  },
  {
    id: 'inf-ix-15',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 15,
    type: 'pg',
    prompt: 'Internet merupakan….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Jaringan tunggal' },
      { id: 'B', text: 'Kumpulan jaringan di seluruh dunia' },
      { id: 'C', text: 'Satu komputer besar' },
      { id: 'D', text: 'Sistem operasi berbasis jaringan' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-ix-16',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 16,
    type: 'pg',
    prompt: 'Aldi ingin mengirim tugas ke guru melalui email. Proses mengirim file ke internet disebut….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Download' },
      { id: 'B', text: 'Upload' },
      { id: 'C', text: 'Save' },
      { id: 'D', text: 'Export' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-ix-17',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 17,
    type: 'pg',
    prompt: 'Etika berinternet yang benar adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Menyebarkan data pribadi' },
      { id: 'B', text: 'Mengirim spam' },
      { id: 'C', text: 'Menghormati privasi' },
      { id: 'D', text: 'Mengambil data tanpa izin' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'inf-ix-18',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 18,
    type: 'pg',
    prompt: 'Alat yang menyaring data berbahaya dari internet adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Speaker' },
      { id: 'B', text: 'Firewall' },
      { id: 'C', text: 'Printer' },
      { id: 'D', text: 'Modem' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-ix-19',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 19,
    type: 'pg',
    prompt: 'Alamat IP digunakan untuk….',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: 'Mengatur tampilan komputer' },
      { id: 'B', text: 'Mengidentifikasi perangkat dalam jaringan' },
      { id: 'C', text: 'Menambah aplikasi' },
      { id: 'D', text: 'Menghapus file' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-ix-20',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 20,
    type: 'pg',
    prompt: 'Data adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Fakta mentah yang belum diolah' },
      { id: 'B', text: 'Hasil kesimpulan' },
      { id: 'C', text: 'Cerita' },
      { id: 'D', text: 'Ringkasan' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-ix-21',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 21,
    type: 'pg',
    prompt: 'Informasi adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Data acak' },
      { id: 'B', text: 'Data yang sudah diolah menjadi bermakna' },
      { id: 'C', text: 'Angka tanpa arti' },
      { id: 'D', text: 'Tabel kosong' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-ix-22',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 22,
    type: 'pg',
    prompt: 'Guru meminta siswa membuat grafik nilai ulangan kelas. Aplikasi yang paling tepat digunakan adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Google Chrome' },
      { id: 'B', text: 'PowerPoint' },
      { id: 'C', text: 'Google Sheet' },
      { id: 'D', text: 'Paint' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'inf-ix-23',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 23,
    type: 'pg',
    prompt: 'Contoh data kualitatif adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Nomor absen' },
      { id: 'B', text: 'Tinggi badan' },
      { id: 'C', text: 'Warna rambut' },
      { id: 'D', text: 'Jumlah nilai' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'inf-ix-24',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 24,
    type: 'pg',
    prompt: 'Contoh data kuantitatif adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Warna mata' },
      { id: 'B', text: 'Nomor sepatu' },
      { id: 'C', text: 'Jenis kelamin' },
      { id: 'D', text: 'Hobi' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-ix-25',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 25,
    type: 'mencocokkan',
    prompt: 'MENJODOHKAN\nCocokkan fungsi spreadsheet:',
    points: 5,
    difficulty: 'sedang',
    options: [],
    matchingPairs: [
      { id: 'p1', leftText: '1. =SUM(A1:A5)', rightText: 'B. Menjumlahkan data' },
      { id: 'p2', leftText: '2. =AVERAGE(B1:B5)', rightText: 'A. Menghitung rata-rata' },
      { id: 'p3', leftText: '3. Diagram batang', rightText: 'C. Membandingkan kategori' }
    ],
    matchingRightOptions: [
      'A. Menghitung rata-rata',
      'B. Menjumlahkan data',
      'C. Membandingkan kategori'
    ]
  },
  {
    id: 'inf-ix-26',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 26,
    type: 'pg',
    prompt: 'Simbol “=” pada spreadsheet digunakan untuk….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Menghapus data' },
      { id: 'B', text: 'Menandai awal rumus' },
      { id: 'C', text: 'Menyisipkan gambar' },
      { id: 'D', text: 'Mengurutkan tabel' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-ix-27',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 27,
    type: 'pg',
    prompt: 'Bagian alamat situs yang menunjukkan nama dan jenis situs ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Password' },
      { id: 'B', text: 'Domain' },
      { id: 'C', text: 'RAM' },
      { id: 'D', text: 'CPU' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-ix-28',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 28,
    type: 'pg',
    prompt: 'Penulisan kata kunci pencarian internet sebaiknya ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Kalimat sangat panjang tidak jelas' },
      { id: 'B', text: 'Kata kunci spesifik dan relevan' },
      { id: 'C', text: 'Kata tidak berhubungan' },
      { id: 'D', text: 'Semua huruf dengan angka' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'inf-ix-29',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 29,
    type: 'pg',
    prompt: 'Rumus =IF(A1>=75,"Tuntas","Belum Tuntas") untuk ....',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: 'Menentukan hasil berdasarkan kondisi' },
      { id: 'B', text: 'Menjumlahkan data' },
      { id: 'C', text: 'Menghapus data salah' },
      { id: 'D', text: 'Mengurutkan nama' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'inf-ix-30',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 30,
    type: 'pg',
    prompt: 'Rumus mencari nilai terbesar pada spreadsheet ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: '=SUM' },
      { id: 'B', text: '=AVERAGE' },
      { id: 'C', text: '=MAX' },
      { id: 'D', text: '=COUNT' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'inf-ix-31',
    bankId: 'qbank-inf',
    subjectId: 'sbj-inf',
    classId: 'cls-9',
    grade: 'IX',
    number: 31,
    type: 'pg',
    prompt: 'Menggunakan karya orang lain dari internet, tindakan benar ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Mengaku sebagai karya sendiri' },
      { id: 'B', text: 'Mencantumkan sumber dan menghormati lisensi/hak cipta' },
      { id: 'C', text: 'Menghapus nama pembuat' },
      { id: 'D', text: 'Memperjualbelikan tanpa izin' }
    ],
    correctAnswers: ['B']
  }
];
