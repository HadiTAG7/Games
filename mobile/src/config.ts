export type GameId =
  | 'fazaa'
  | 'dallal'
  | 'auction'
  | 'scale'
  | 'mystery'
  | 'faker'
  | 'top10'
  | 'herd'
  | 'time'
  | 'seen'
  | 'letters'
  | 'outsider'
  | 'mafia'
  | 'feud'
  | 'who'
  | 'truth'
  | 'scam';

export interface GameMeta {
  id: GameId;
  name: string;
  tagline: string;
  modeLabel: string;
  countLabel: string;
  icon: string; // Ionicons name
  accent: string;
  bg: string;
  card: string;
  teamGame?: boolean;
  cover?: boolean;
}

export const DEFAULT_SERVER_URL = 'https://herd-game-hf2y.onrender.com';

export const GAME_CATALOG: GameMeta[] = [
  {
    id: 'scale',
    name: 'المقياس',
    tagline: 'تلميح واحد ومؤشر يختبر تفكيركم',
    modeLabel: 'كل واحد لحاله',
    countLabel: '150 مقياس',
    icon: 'compass-outline',
    accent: '#facc15',
    bg: '#0d1230',
    card: '#192252',
    cover: true,
  },
  {
    id: 'mystery',
    name: 'خمن المجهول',
    tagline: 'نفس السؤال للكل إلا واحد… مين المختلف؟',
    modeLabel: 'كل واحد لحاله',
    countLabel: '150 سؤال',
    icon: 'search-outline',
    accent: '#2dd4bf',
    bg: '#08242a',
    card: '#103b45',
    cover: true,
  },
  {
    id: 'faker',
    name: 'الممثل',
    tagline: 'تأشير وأصابع وتعبير وجه… وواحد يمثّل!',
    modeLabel: 'كل واحد لحاله',
    countLabel: '150 مهمة',
    icon: 'film-outline',
    accent: '#facc15',
    bg: '#1e0a2e',
    card: '#32144b',
    cover: true,
  },
  {
    id: 'top10',
    name: 'عدّدها',
    tagline: 'توب 10 بالعكس… والعاشر بألف نقطة!',
    modeLabel: 'كل واحد لحاله',
    countLabel: '48 قائمة',
    icon: 'list-outline',
    accent: '#2fe0a0',
    bg: '#081b15',
    card: '#112e25',
    cover: true,
  },
  {
    id: 'herd',
    name: 'عقلية القطيع',
    tagline: 'فكّر مثل القطيع… أو اطلع منه',
    modeLabel: 'كل واحد لحاله',
    countLabel: '1296 سؤال',
    icon: 'people-outline',
    accent: '#4cd964',
    bg: '#0d1d14',
    card: '#163022',
    cover: true,
  },
  {
    id: 'time',
    name: 'تحدي الوقت',
    tagline: 'فريقين وساعتين وصور من 50 فئة',
    modeLabel: 'فريقين',
    countLabel: '2271 بطاقة',
    icon: 'timer-outline',
    accent: '#ff8a3d',
    bg: '#231309',
    card: '#382011',
    teamGame: true,
    cover: true,
  },
  {
    id: 'seen',
    name: 'سين جيم',
    tagline: 'لوحة أسئلة ووسائل مساعدة وسرقة نقاط',
    modeLabel: 'فريقين',
    countLabel: '828 سؤال',
    icon: 'help-circle-outline',
    accent: '#4da3ff',
    bg: '#0b172c',
    card: '#142746',
    teamGame: true,
    cover: true,
  },
  {
    id: 'letters',
    name: 'حروف',
    tagline: 'بازر بالجوال، وأول فريق يوصّل يكسب',
    modeLabel: 'فريقين',
    countLabel: '794 سؤال',
    icon: 'grid-outline',
    accent: '#f5b726',
    bg: '#201809',
    card: '#332711',
    teamGame: true,
    cover: true,
  },
  {
    id: 'outsider',
    name: 'برا السالفة',
    tagline: 'الكل يعرف السالفة إلا واحد',
    modeLabel: 'كل واحد لحاله',
    countLabel: '1025 كلمة',
    icon: 'eye-off-outline',
    accent: '#ff4f8b',
    bg: '#240b18',
    card: '#3a1428',
    cover: true,
  },
  {
    id: 'mafia',
    name: 'مافيا',
    tagline: 'أدوار سرية، والشاشة هي الراوي',
    modeLabel: 'أدوار سرية',
    countLabel: '6 أدوار',
    icon: 'moon-outline',
    accent: '#ef4444',
    bg: '#1c0b0e',
    card: '#301419',
    cover: true,
  },
  {
    id: 'feud',
    name: 'فاميلي فيود',
    tagline: 'خمّن أشهر الأجوبة قبل الفريق الثاني',
    modeLabel: 'فريقين',
    countLabel: '156 سؤال',
    icon: 'stats-chart-outline',
    accent: '#ffd23f',
    bg: '#12142b',
    card: '#1f2347',
    teamGame: true,
    cover: true,
  },
  {
    id: 'who',
    name: 'مين فينا؟',
    tagline: 'سؤال عن الشلة، وتصويت بالسر',
    modeLabel: 'كل واحد لحاله',
    countLabel: '176 سؤال',
    icon: 'hand-left-outline',
    accent: '#c084fc',
    bg: '#1a0e2e',
    card: '#2b194a',
    cover: true,
  },
  {
    id: 'truth',
    name: 'صح ولا خطأ',
    tagline: 'عبارة وثواني تجاوب فيها، والأسرع ياخذ أكثر',
    modeLabel: 'كل واحد لحاله',
    countLabel: '320 عبارة',
    icon: 'checkmark-done-circle-outline',
    accent: '#38bdf8',
    bg: '#0a1c28',
    card: '#133044',
    cover: true,
  },
  {
    id: 'scam',
    name: 'مين النصاب؟',
    tagline: 'واحد ما يعرف الكلمة… وعنده مهمة سرية',
    modeLabel: 'كل واحد لحاله',
    countLabel: '1025 كلمة',
    icon: 'finger-print-outline',
    accent: '#fb7185',
    bg: '#210d17',
    card: '#361626',
    cover: true,
  },
  {
    id: 'fazaa', name: 'فزعة',
    tagline: 'نادِ بالأمر وفزّع للي يحتاج زرّك',
    modeLabel: 'تعاون', countLabel: 'تحدّي الوقت', icon: 'flash-outline',
    accent: '#5eead4', bg: '#082924', card: '#10413b', cover: true,
  },
  {
    id: 'dallal', name: 'صفّ الدلال',
    tagline: 'حلّوا الألغاز مع بعض أو تسابقوا بفرق',
    modeLabel: 'تعاون وسباق', countLabel: 'ألغاز متنوعة', icon: 'reorder-four-outline',
    accent: '#fcd68d', bg: '#2c1b12', card: '#492d20', cover: true,
  },
  {
    id: 'auction', name: 'المزاد',
    tagline: 'زايد بعدد الأجوبة ووفّ بوعدك',
    modeLabel: 'منافسة', countLabel: 'مزايدة سرّية', icon: 'hammer-outline',
    accent: '#fda4af', bg: '#300f23', card: '#4a1d37', cover: true,
  },
];

export const GAME_BY_ID: Record<string, GameMeta> = Object.fromEntries(
  GAME_CATALOG.map((g) => [g.id, g]),
);
