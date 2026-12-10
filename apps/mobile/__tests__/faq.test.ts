import { createFaqSearch } from '../src/offline/faqSearch';

const faq = [
  {
    id: '1',
    q: 'What is the address of Sawah Indah Villas?',
    a: 'Jl. Raya Ubud 12',
    keywords: ['hotel', 'address', 'ubud'],
  },
  {
    id: '2',
    q: 'What is the emergency number in Indonesia?',
    a: '112',
    keywords: ['police', 'ambulance', 'emergency'],
  },
  {
    id: '3',
    q: 'Where can I find Jain food in Ubud?',
    a: 'Try Sari Organik',
    keywords: ['jain', 'veg', 'food'],
  },
];

test('finds the hotel address offline', () => {
  expect(createFaqSearch(faq as never)('hotel address')[0]?.id).toBe('1');
});
test('finds emergency numbers with a typo', () => {
  expect(createFaqSearch(faq as never)('emergancy number')[0]?.id).toBe('2');
});
test('finds jain food', () => {
  expect(createFaqSearch(faq as never)('jain food')[0]?.id).toBe('3');
});
