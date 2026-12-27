import type { ExpenseCategory } from '@/types';

export const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  food: '식비',
  transport: '교통',
  lodging: '숙박',
  shopping: '쇼핑',
  sightseeing: '관광',
  other: '기타',
};

export const CATEGORY_ORDER: ExpenseCategory[] = [
  'food',
  'transport',
  'lodging',
  'shopping',
  'sightseeing',
  'other',
];

const RULES: { category: ExpenseCategory; keywords: string[] }[] = [
  {
    category: 'food',
    keywords: [
      'ramen',
      '라멘',
      'sushi',
      '스시',
      'cafe',
      '카페',
      'coffee',
      '커피',
      'restaurant',
      '식당',
      'meal',
      'food',
      'bakery',
      'conbini',
      '편의점',
      'mart',
      '마트',
      '居酒屋',
      'izakaya',
    ],
  },
  {
    category: 'transport',
    keywords: [
      'taxi',
      '택시',
      'uber',
      'bus',
      '버스',
      'train',
      '지하철',
      'metro',
      'subway',
      'jr',
      '航空',
      'airport',
      '공항',
      'suica',
      'icoca',
    ],
  },
  {
    category: 'lodging',
    keywords: ['hotel', '호텔', 'hostel', 'ryokan', '숙소', 'airbnb', 'inn', 'motel'],
  },
  {
    category: 'shopping',
    keywords: [
      'store',
      'shop',
      'mart',
      '백화점',
      'department',
      'donki',
      'uniqlo',
      '쇼핑',
      'drug',
      '약국',
    ],
  },
  {
    category: 'sightseeing',
    keywords: [
      'museum',
      '박물관',
      'temple',
      '사원',
      'castle',
      '성',
      'ticket',
      '입장',
      'theme',
      'usj',
      'disney',
    ],
  },
];

export function classifyExpense(title: string, note?: string): ExpenseCategory {
  const haystack = `${title} ${note ?? ''}`.toLowerCase();
  for (const rule of RULES) {
    if (rule.keywords.some((kw) => haystack.includes(kw.toLowerCase()))) {
      return rule.category;
    }
  }
  return 'other';
}