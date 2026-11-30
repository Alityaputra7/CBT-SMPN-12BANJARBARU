import { Question } from '../types/cbt';

// =========================================================================
// PRAKARYA KELAS VII - PENILAIAN AKHIR SEMESTER GANJIL (PAS)
// Sumber: SOAL ULANGAN SEMESTER GANJIL PRAKARYA KELAS 7.pdf (30 Soal Verbatim)
// =========================================================================
export const PRAKARYA_KELAS_7_QUESTIONS: Question[] = [
  {
    id: 'pky-vii-1',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 1,
    type: 'pg',
    prompt:
      'Rani membuat kerajinan dari serat pandan. Ia mengolah daun pandan menjadi anyaman yang kemudian dijadikan tas. Bagian proses yang dilakukan Rani termasuk dalam….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Pembuatan desain' },
      { id: 'B', text: 'Pengolahan bahan serat' },
      { id: 'C', text: 'Pembuatan kemasan' },
      { id: 'D', text: 'Finishing produk' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'pky-vii-2',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 2,
    type: 'pg',
    prompt: 'Serat yang berasal dari hewan dan memiliki bentuk filamen panjang adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Wol' },
      { id: 'B', text: 'Sutra' },
      { id: 'C', text: 'Kapas' },
      { id: 'D', text: 'Rami' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'pky-vii-3',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 3,
    type: 'pg',
    prompt:
      'Andi ingin membuat budi daya tanaman kangkung. Namun ia tidak memiliki lahan yang luas. Teknik budi daya yang paling tepat digunakan Andi adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Sistem vertikultur' },
      { id: 'B', text: 'Penanaman langsung di tanah' },
      { id: 'C', text: 'Sistem lahan basah' },
      { id: 'D', text: 'Penanaman sistem tumpangsari' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'pky-vii-4',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 4,
    type: 'pg',
    prompt: 'Berikut yang bukan termasuk media tanam adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Tanah' },
      { id: 'B', text: 'Kompos' },
      { id: 'C', text: 'Arang sekam' },
      { id: 'D', text: 'Plastik mika' }
    ],
    correctAnswers: ['D']
  },
  {
    id: 'pky-vii-5',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 5,
    type: 'pg',
    prompt:
      'Seorang siswa membuat jus buah mangga. Setelah diblender, jus dibiarkan di udara terbuka selama 3 jam sehingga warnanya berubah kecokelatan. Penyebab utama perubahan warna jus tersebut adalah….',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: 'Kandungan gula berkurang' },
      { id: 'B', text: 'Terjadi oksidasi' },
      { id: 'C', text: 'Jus terkena panas blender' },
      { id: 'D', text: 'Air dalam buah menguap' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'pky-vii-6',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 6,
    type: 'pg',
    prompt: 'Teknik memasak yang menggunakan uap panas tanpa kontak langsung dengan air adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Menggoreng' },
      { id: 'B', text: 'Mengukus' },
      { id: 'C', text: 'Merebus' },
      { id: 'D', text: 'Memanggang' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'pky-vii-7',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 7,
    type: 'pg',
    prompt:
      'Perhatikan gambar miniatur berikut:\nBagian jembatan yang berfungsi menahan beban utama dengan gaya tarik adalah….',
    imageUrl: '/images/soal/prakarya_kelas7_no7.png',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: 'Dek' },
      { id: 'B', text: 'Pilar' },
      { id: 'C', text: 'Kabel utama' },
      { id: 'D', text: 'Anchorage' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'pky-vii-8',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 8,
    type: 'pg',
    prompt:
      'Perhatikan gambar tanaman hidroponik wick system berikut:\nFungsi sumbu pada sistem hidroponik tersebut adalah….',
    imageUrl: '/images/soal/prakarya_kelas7_no8.jpg',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Mencegah hama datang' },
      { id: 'B', text: 'Menyerap nutrisi ke akar tanaman' },
      { id: 'C', text: 'Mempercepat fotosintesis' },
      { id: 'D', text: 'Mengatur suhu air' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'pky-vii-9',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 9,
    type: 'pg',
    prompt: 'Bahan yang paling tepat untuk membuat miniatur jembatan gantung adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Stik es krim dan tali rafia' },
      { id: 'B', text: 'Paku dan kayu besar' },
      { id: 'C', text: 'Batako dan semen' },
      { id: 'D', text: 'Pipa besi' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'pky-vii-10',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 10,
    type: 'pg',
    prompt: 'Dalam membuat kerajinan batik tie-dye, Dina mengikat kain sebelum mewarnai. Tujuan pengikatan tersebut adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Membuat warna menjadi lebih gelap' },
      { id: 'B', text: 'Membuat motif tertentu' },
      { id: 'C', text: 'Membersihkan kain agar tidak kotor' },
      { id: 'D', text: 'Membantu kain cepat kering' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'pky-vii-11',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 11,
    type: 'pg_kompleks',
    prompt: 'Yang termasuk serat alam adalah…. PILIHAN LEBIH DARI SATU',
    points: 5,
    difficulty: 'sedang',
    options: [
      { id: 'A', text: 'Polyester' },
      { id: 'B', text: 'Kapas' },
      { id: 'C', text: 'Mendong' },
      { id: 'D', text: 'Nilon' }
    ],
    correctAnswers: ['B', 'C']
  },
  {
    id: 'pky-vii-12',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 12,
    type: 'pg',
    prompt: 'Proses awal dalam budi daya tanaman adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Pemupukan' },
      { id: 'B', text: 'Penyemaian benih' },
      { id: 'C', text: 'Penyiangan' },
      { id: 'D', text: 'Panen awal' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'pky-vii-13',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 13,
    type: 'pg',
    prompt: 'Contoh hasil samping buah yang dapat diolah menjadi produk adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Kulit jeruk' },
      { id: 'B', text: 'Daging buah mangga' },
      { id: 'C', text: 'Air kelapa' },
      { id: 'D', text: 'Susu segar' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'pky-vii-14',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 14,
    type: 'pg',
    prompt: 'Fungsi finishing pada kerajinan adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Mempercepat proses pembuatan' },
      { id: 'B', text: 'Menambah nilai estetika' },
      { id: 'C', text: 'Mengirit bahan baku' },
      { id: 'D', text: 'Menyimpan bahan baku' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'pky-vii-15',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 15,
    type: 'mencocokkan',
    prompt: 'MENJODOHKAN\nJodohkan jenis jembatan dengan cirinya:',
    points: 5,
    difficulty: 'sedang',
    options: [],
    matchingPairs: [
      { id: 'p1', leftText: 'A. Jembatan gantung', rightText: '1. Menggunakan kabel utama' },
      { id: 'p2', leftText: 'B. Jembatan beton', rightText: '2. Terbuat dari campuran semen' },
      { id: 'p3', leftText: 'C. Jembatan kayu', rightText: '3. Ringan dan mudah dibuat' }
    ],
    matchingRightOptions: [
      '1. Menggunakan kabel utama',
      '2. Terbuat dari campuran semen',
      '3. Ringan dan mudah dibuat'
    ]
  },
  {
    id: 'pky-vii-16',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 16,
    type: 'pg',
    prompt: 'Yang termasuk teknik panas kering dalam pengolahan buah adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Menggoreng' },
      { id: 'B', text: 'Mengukus' },
      { id: 'C', text: 'Merebus' },
      { id: 'D', text: 'Mengungkep' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'pky-vii-17',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 17,
    type: 'pg',
    prompt: 'Pilar pada jembatan gantung berfungsi sebagai….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Pengikat dek' },
      { id: 'B', text: 'Penyangga kabel utama' },
      { id: 'C', text: 'Penambah estetika jembatan' },
      { id: 'D', text: 'Pengatur kecepatan angin' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'pky-vii-18',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 18,
    type: 'pg',
    prompt: 'Contoh tanaman yang cocok untuk hidroponik adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Bayam' },
      { id: 'B', text: 'Kacang tanah' },
      { id: 'C', text: 'Ubi kayu' },
      { id: 'D', text: 'Singkong' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'pky-vii-19',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 19,
    type: 'pg',
    prompt: 'Yang termasuk produk olahan buah tanpa pemanasan adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Keripik apel' },
      { id: 'B', text: 'Salad buah' },
      { id: 'C', text: 'Selai nanas' },
      { id: 'D', text: 'Puding buah' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'pky-vii-20',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 20,
    type: 'pg',
    prompt: 'Dalam pembuatan miniatur jembatan, langkah terakhir adalah….',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Pemotongan bahan' },
      { id: 'B', text: 'Perakitan pilar' },
      { id: 'C', text: 'Pemasangan kabel utama' },
      { id: 'D', text: 'Finishing' }
    ],
    correctAnswers: ['D']
  },
  {
    id: 'pky-vii-21',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 21,
    type: 'pg',
    prompt: 'Bahan serat alam yang berasal dari tumbuhan dan sering digunakan untuk membuat kerajinan anyaman adalah ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Nilon' },
      { id: 'B', text: 'Polyester' },
      { id: 'C', text: 'Pandan' },
      { id: 'D', text: 'Akrilik' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'pky-vii-22',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 22,
    type: 'pg',
    prompt: 'Tujuan utama perendaman benih sebelum ditanam adalah ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Mempercepat perkecambahan' },
      { id: 'B', text: 'Mengubah warna benih' },
      { id: 'C', text: 'Menghilangkan ukuran benih' },
      { id: 'D', text: 'Membuat benih menjadi keras' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'pky-vii-23',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 23,
    type: 'pg',
    prompt: 'Tanaman sayuran yang paling cocok dibudidayakan menggunakan sistem hidroponik adalah ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Singkong' },
      { id: 'B', text: 'Selada' },
      { id: 'C', text: 'Kelapa' },
      { id: 'D', text: 'Durian' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'pky-vii-24',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 24,
    type: 'pg',
    prompt: 'Kegiatan memindahkan bibit dari tempat persemaian ke tempat penanaman disebut ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Pemupukan' },
      { id: 'B', text: 'Penyiraman' },
      { id: 'C', text: 'Penyiangan' },
      { id: 'D', text: 'Transplantasi' }
    ],
    correctAnswers: ['D']
  },
  {
    id: 'pky-vii-25',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 25,
    type: 'pg',
    prompt: 'Salah satu cara menjaga kesegaran buah setelah dipanen adalah ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Menjemur di bawah matahari' },
      { id: 'B', text: 'Menyimpan pada suhu dingin' },
      { id: 'C', text: 'Membiarkan di tempat terbuka' },
      { id: 'D', text: 'Mencampur dengan bahan kimia sembarangan' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'pky-vii-26',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 26,
    type: 'pg',
    prompt: 'Contoh produk olahan buah yang dibuat melalui proses pengeringan adalah ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Jus mangga' },
      { id: 'B', text: 'Salad buah' },
      { id: 'C', text: 'Manisan buah kering' },
      { id: 'D', text: 'Es buah' }
    ],
    correctAnswers: ['C']
  },
  {
    id: 'pky-vii-27',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 27,
    type: 'pg',
    prompt: 'Teknik tie-dye menghasilkan motif pada kain dengan cara ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Mengikat dan mencelupkan kain ke dalam pewarna' },
      { id: 'B', text: 'Memotong kain menjadi beberapa bagian' },
      { id: 'C', text: 'Menjahit kain menggunakan mesin' },
      { id: 'D', text: 'Menempelkan kertas pada kain' }
    ],
    correctAnswers: ['A']
  },
  {
    id: 'pky-vii-28',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 28,
    type: 'pg',
    prompt: 'Dalam pembuatan miniatur jembatan, lem digunakan untuk ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Memperindah warna jembatan' },
      { id: 'B', text: 'Mengukur panjang bahan' },
      { id: 'C', text: 'Memotong bahan' },
      { id: 'D', text: 'Merekatkan bagian-bagian jembatan' }
    ],
    correctAnswers: ['D']
  },
  {
    id: 'pky-vii-29',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 29,
    type: 'pg',
    prompt: 'Bagian jembatan yang menjadi tempat kendaraan atau orang melintas disebut ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Pilar' },
      { id: 'B', text: 'Dek jembatan' },
      { id: 'C', text: 'Kabel utama' },
      { id: 'D', text: 'Anchorage' }
    ],
    correctAnswers: ['B']
  },
  {
    id: 'pky-vii-30',
    bankId: 'qbank-seni',
    subjectId: 'sbj-seni',
    classId: 'cls-1',
    grade: 'VII',
    number: 30,
    type: 'pg',
    prompt: 'Salah satu tujuan pengemasan produk olahan buah adalah ....',
    points: 5,
    difficulty: 'mudah',
    options: [
      { id: 'A', text: 'Mempercepat pembusukan' },
      { id: 'B', text: 'Mengurangi kualitas produk' },
      { id: 'C', text: 'Melindungi produk dan menjaga kualitasnya' },
      { id: 'D', text: 'Menghilangkan rasa buah' }
    ],
    correctAnswers: ['C']
  }
];
