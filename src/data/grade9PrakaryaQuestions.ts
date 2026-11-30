import { Question } from '../types/cbt';

// =========================================================================
// PRAKARYA KELAS IX - PENILAIAN AKHIR SEMESTER GANJIL (PAS)
// Sumber: SOAL ULANGAN SEMESTER GANJIL PRAKARYA KELAS 9.pdf (29 Soal Verbatim)
// Catatan: Stimulus gambar No. 4 dan pertanyaan No. 5 pada PDF merupakan satu kesatuan soal No. 4,
// sehingga penomoran 1-29 selaras 100% dengan tabel kunci jawaban resmi halaman 4 (No. 1 - 29).
// =========================================================================
export const PRAKARYA_KELAS_9_QUESTIONS: Question[] = [
  {
    id: 'pky-ix-1',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 1,
    type: 'pg',
    prompt:
      'Bacalah teks berikut:\n"Kerajinan diciptakan dengan menekankan unsur keindahan (estetika) dan keterampilan tangan. Banyak produk kerajinan dibuat dari bahan alam seperti bambu, rotan, tanah liat, dan serat alami."\nPertanyaan:\nMengapa unsur estetika penting dalam kerajinan?',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Agar produk terlihat menarik dan memiliki nilai jual' },
      { id: 'B', text: 'Agar kerajinan cepat rusak' },
      { id: 'C', text: 'Agar kerajinan tidak dapat digunakan' },
      { id: 'D', text: 'Agar produksi menjadi lebih lama' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'pky-ix-2',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 2,
    type: 'pg',
    prompt:
      'Siti ingin membuat tempat pensil dari bahan keras. Ia memiliki pilihan bahan berikut: tanah liat, bambu, kain flanel, dan kertas bekas.\nBahan paling sesuai untuk membuat tempat pensil tahan lama adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Kain flanel' },
      { id: 'B', text: 'Tanah liat' },
      { id: 'C', text: 'Bambu' },
      { id: 'D', text: 'Kertas bekas' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'pky-ix-3',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 3,
    type: 'pg',
    prompt:
      'MENJODOHKAN\nJodohkan bahan dengan teknik yang sesuai!\n1. Bambu\n2. Tanah liat\n3. Kertas bekas\n\nA. Mengukir\nB. Membentuk / memijit\nC. Menempel (kolase)\n\nPasangan benar adalah….',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: '1–A, 2–B, 3–C' },
      { id: 'B', text: '1–B, 2–C, 3–A' },
      { id: 'C', text: '1–C, 2–A, 3–B' },
      { id: 'D', text: '1–A, 2–C, 3–B' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'pky-ix-4',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 4,
    type: 'pg',
    prompt:
      'Perhatikan gambar kerajinan berikut:\nBagian yang paling menentukan “fungsi pakai” dari produk tersebut adalah….',
    imageUrl: '/images/soal/prakarya_kelas9_no4.png',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: 'Motif warna' },
      { id: 'B', text: 'Bentuk dasar vas' },
      { id: 'C', text: 'Tekstur anyaman' },
      { id: 'D', text: 'Harga jual' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'pky-ix-5',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 5,
    type: 'pg',
    prompt:
      '"Pengemasan kerajinan bertujuan untuk melindungi, mempermudah pengiriman, dan memperindah tampilan produk."\nBerdasarkan teks, fungsi pengemasan yang berhubungan dengan pemasaran adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Perlindungan barang' },
      { id: 'B', text: 'Estetika kemasan' },
      { id: 'C', text: 'Ketebalan kardus' },
      { id: 'D', text: 'Bahan kemasan' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'pky-ix-6',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 6,
    type: 'pg_kompleks',
    prompt: 'Manakah yang termasuk bahan keras alam? PILIHAN LEBIH DARI SATU',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Kayu jati' },
      { id: 'B', text: 'Rotan' },
      { id: 'C', text: 'Kain satin' },
      { id: 'D', text: 'Plastik' }
    ],
    correctAnswers: ['A', 'B']
  },
  {
    id: 'pky-ix-7',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 7,
    type: 'pg',
    prompt:
      '"Kolam terpal sering digunakan oleh pembudidaya ikan pemula karena lebih mudah dirawat dan tidak membutuhkan lahan luas."\nBerdasarkan teks, kelebihan kolam terpal adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Air tidak pernah kotor' },
      { id: 'B', text: 'Tidak pernah bocor' },
      { id: 'C', text: 'Mudah dirawat' },
      { id: 'D', text: 'Tidak perlu memberi pakan' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'pky-ix-8',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 8,
    type: 'pg',
    prompt:
      'Pak Rudi melihat ikan di kolamnya bergerak lambat, warna pucat, dan sering muncul ke permukaan air.\nApa dugaan masalah utama yang terjadi?',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Air kekurangan oksigen' },
      { id: 'B', text: 'Kebanyakan sinar matahari' },
      { id: 'C', text: 'Pakan terlalu berkualitas' },
      { id: 'D', text: 'Kolam terlalu besar' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'pky-ix-9',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 9,
    type: 'pg_kompleks',
    prompt: 'Ciri ikan sehat ditunjukkan oleh….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Gerakan aktif' },
      { id: 'B', text: 'Warna cerah' },
      { id: 'C', text: 'Sirip rusak' },
      { id: 'D', text: 'Tidak mau makan' }
    ],
    correctAnswers: ['A', 'B']
  },
  {
    id: 'pky-ix-10',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 10,
    type: 'pg',
    prompt:
      'Penyebab utama kematian ikan di kolam adalah kualitas air yang buruk.\nApa indikator sederhana bahwa air kolam perlu diganti?',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Air berbau dan keruh' },
      { id: 'B', text: 'Air berwarna bening' },
      { id: 'C', text: 'Ikan berenang lincah' },
      { id: 'D', text: 'Banyak tanaman air' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'pky-ix-11',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 11,
    type: 'pg',
    prompt:
      '"Pengolahan pangan adalah proses mengubah bahan mentah menjadi makanan siap konsumsi melalui teknik tertentu seperti penggorengan, pengukusan, dan fermentasi."\nPertanyaan:\nMengapa sanitasi penting dalam pengolahan pangan?',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Agar makanan cepat basi' },
      { id: 'B', text: 'Agar alat selalu tampak baru' },
      { id: 'C', text: 'Agar makanan aman dikonsumsi' },
      { id: 'D', text: 'Agar harga makanan naik' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'pky-ix-12',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 12,
    type: 'pg',
    prompt: 'Lihat gambar berikut:\nTeknik memasak yang ditunjukkan gambar adalah….',
    imageUrl: '/images/soal/prakarya_kelas9_no13.jpg',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Penggorengan' },
      { id: 'B', text: 'Pengukusan' },
      { id: 'C', text: 'Fermentasi' },
      { id: 'D', text: 'Pembakaran' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'pky-ix-13',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 13,
    type: 'pg',
    prompt:
      'Rina ingin membuat makanan tahan lama tanpa mengubah rasanya terlalu banyak. Ia mempertimbangkan teknik memasak berikut:\n1. Menggoreng\n2. Mengukus\n3. Fermentasi\n4. Memanggang\nTeknik yang paling tepat adalah….',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: 'Menggoreng' },
      { id: 'B', text: 'Fermentasi' },
      { id: 'C', text: 'Mengukus' },
      { id: 'D', text: 'Memanggang' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'pky-ix-14',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 14,
    type: 'pg',
    prompt:
      'MENJODOHKAN\nCocokkan bahan dengan produk olahannya!\n1. Kedelai\n2. Pisang\n3. Ikan\n\nA. Pepes\nB. Tempe\nC. Keripik\n\nPasangan benar adalah….',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: '1–B, 2–C, 3–A' },
      { id: 'B', text: '1–C, 2–A, 3–B' },
      { id: 'C', text: '1–A, 2–C, 3–B' },
      { id: 'D', text: '1–B, 2–A, 3–C' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'pky-ix-15',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 15,
    type: 'pg',
    prompt:
      'Bacalah informasi:\n"Label pangan wajib mencantumkan nama produk, komposisi, dan tanggal kedaluwarsa."\nManakah yang wajib dicantumkan?',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Logo favorit' },
      { id: 'B', text: 'Nama produk' },
      { id: 'C', text: 'Foto pembeli' },
      { id: 'D', text: 'Lagu tema' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'pky-ix-16',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 16,
    type: 'pg_kompleks',
    prompt: 'Produk yang dihasilkan melalui fermentasi adalah…. PILIHAN LEBIH DARI SATU',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: 'Tempe' },
      { id: 'B', text: 'Roti' },
      { id: 'C', text: 'Ayam goreng' },
      { id: 'D', text: 'Tape singkong' }
    ],
    correctAnswers: ['A', 'B', 'D']
  },
  {
    id: 'pky-ix-17',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 17,
    type: 'pg',
    prompt:
      '"Rekayasa adalah proses menerapkan teknologi untuk memecahkan masalah, misalnya membuat rangkaian listrik sederhana."\nBerdasarkan teks, tujuan rekayasa adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Menggambar benda seni' },
      { id: 'B', text: 'Memecahkan masalah' },
      { id: 'C', text: 'Menghasilkan lagu' },
      { id: 'D', text: 'Membuat mainan saja' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'pky-ix-18',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 18,
    type: 'pg',
    prompt: 'Berdasarkan gambar, apa kelebihan rangkaian seri?',
    imageUrl: '/images/soal/prakarya_kelas9_no19.jpg',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Hemat kabel' },
      { id: 'B', text: 'Semua lampu tetap menyala saat satu lampu mati' },
      { id: 'C', text: 'Arus mengalir melalui banyak jalur' },
      { id: 'D', text: 'Tidak perlu baterai' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'pky-ix-19',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 19,
    type: 'pg',
    prompt:
      'Sebuah miniatur kincir angin dapat berputar saat terkena angin dari kipas.\nPrinsip kerja alat tersebut berkaitan dengan energi….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Angin' },
      { id: 'B', text: 'Panas' },
      { id: 'C', text: 'Kimia' },
      { id: 'D', text: 'Bunyi' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'pky-ix-20',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 20,
    type: 'pg',
    prompt: 'Dalam pembuatan kerajinan, nilai ergonomis berkaitan dengan ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Keindahan warna produk' },
      { id: 'B', text: 'Kenyamanan dan keamanan saat digunakan' },
      { id: 'C', text: 'Harga jual produk' },
      { id: 'D', text: 'Bentuk kemasan produk' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'pky-ix-21',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 21,
    type: 'pg',
    prompt: 'Bahan alam yang dapat digunakan untuk membuat kerajinan anyaman adalah ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Kaca' },
      { id: 'B', text: 'Plastik sintetis' },
      { id: 'C', text: 'Rotan' },
      { id: 'D', text: 'Aluminium' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'pky-ix-22',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 22,
    type: 'pg',
    prompt: 'Teknik membentuk tanah liat dengan cara menekan dan memijit menggunakan tangan disebut ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Teknik pijit' },
      { id: 'B', text: 'Teknik anyam' },
      { id: 'C', text: 'Teknik ukir' },
      { id: 'D', text: 'Teknik tempel' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'pky-ix-23',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 23,
    type: 'pg',
    prompt: 'Seorang pengrajin membuat produk dari kertas bekas menjadi hiasan dinding. Kegiatan tersebut merupakan contoh ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Pemborosan bahan' },
      { id: 'B', text: 'Penggunaan bahan sintetis' },
      { id: 'C', text: 'Pengolahan bahan tambang' },
      { id: 'D', text: 'Pemanfaatan limbah menjadi kerajinan' }
    ],
    correctAnswers: ['D']
  },
  {
    id: 'pky-ix-24',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 24,
    type: 'pg',
    prompt: 'Hal yang harus diperhatikan dalam menentukan desain kerajinan adalah ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Warna harus selalu gelap' },
      { id: 'B', text: 'Fungsi, bentuk, bahan, dan keindahan' },
      { id: 'C', text: 'Ukuran harus selalu besar' },
      { id: 'D', text: 'Harga bahan harus mahal' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'pky-ix-25',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 25,
    type: 'pg',
    prompt: 'Proses pengolahan bahan pangan dengan bantuan mikroorganisme disebut ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Pengeringan' },
      { id: 'B', text: 'Penggorengan' },
      { id: 'C', text: 'Fermentasi' },
      { id: 'D', text: 'Pembakaran' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'pky-ix-26',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 26,
    type: 'pg',
    prompt: 'Bahan utama yang digunakan dalam pembuatan tempe adalah ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Kedelai' },
      { id: 'B', text: 'Jagung' },
      { id: 'C', text: 'Singkong' },
      { id: 'D', text: 'Kentang' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'pky-ix-27',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 27,
    type: 'pg',
    prompt: 'Teknik pengolahan makanan menggunakan air mendidih secara langsung disebut ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Frying' },
      { id: 'B', text: 'Baking' },
      { id: 'C', text: 'Steaming' },
      { id: 'D', text: 'Boiling' }
    ],
    correctAnswers: ['D']
  },
  {
    id: 'pky-ix-28',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 28,
    type: 'pg',
    prompt: 'Mengapa makanan perlu dikemas dengan baik setelah proses pengolahan?',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Agar makanan cepat basi' },
      { id: 'B', text: 'Agar makanan terlindungi dari kontaminasi' },
      { id: 'C', text: 'Agar berat makanan bertambah' },
      { id: 'D', text: 'Agar warna makanan berubah' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'pky-ix-29',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-9',
    grade: 'IX',
    number: 29,
    type: 'pg',
    prompt: 'Informasi tanggal kedaluwarsa pada kemasan makanan bertujuan untuk ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Menunjukkan harga produk' },
      { id: 'B', text: 'Menambah keindahan kemasan' },
      { id: 'C', text: 'Memberikan informasi batas aman konsumsi produk' },
      { id: 'D', text: 'Menunjukkan nama pembuat produk' }
    ],
    correctAnswers: ['C']
  }
];
