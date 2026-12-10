import { fireEvent, render, screen } from '@testing-library/react-native';
import '../src/i18n';
import { delayText } from '../src/components/GuardianAlert';
import { PriceCard } from '../src/components/PriceCard';
import { StatusChip } from '../src/components/ui';

test('PriceCard shows old, new and pay action', async () => {
  const onConfirm = jest.fn();
  await render(
    <PriceCard
      quote={{ item: 'Room upgrade', oldPricePaise: 100000_00, newPricePaise: 106500_00, diffPaise: 6500_00 }}
      onConfirm={onConfirm}
      onKeep={() => {}}
    />,
  );
  expect(screen.getByText('₹1,00,000')).toBeTruthy();
  expect(screen.getByText('₹1,06,500')).toBeTruthy();
  await fireEvent.press(screen.getByText('Confirm and pay ₹6,500'));
  expect(onConfirm).toHaveBeenCalled();
});

test('PriceCard refund wording', async () => {
  await render(
    <PriceCard
      quote={{ item: 'Cancel', oldPricePaise: 5000_00, newPricePaise: 1500_00, diffPaise: -3500_00 }}
      onConfirm={() => {}}
    />,
  );
  expect(screen.getByText('Confirm and get ₹3,500 back')).toBeTruthy();
});

test('StatusChip renders label', async () => {
  await render(<StatusChip kind="savedOffline" />);
  expect(screen.getByText('Saved offline')).toBeTruthy();
});

test('delayText is human readable', () => {
  expect(typeof delayText(150)).toBe('string');
});

test('PriceCard warns when the price changed on re-quote, and free changes say "Confirm change"', async () => {
  await render(
    <PriceCard
      quote={{ item: 'Extra night', oldPricePaise: 0, newPricePaise: 15500_00, diffPaise: 15500_00 }}
      priceChangedFrom={14000_00}
      onConfirm={() => {}}
    />,
  );
  expect(screen.getByText('The price changed from ₹14,000 to ₹15,500')).toBeTruthy();
  await render(
    <PriceCard
      quote={{ item: 'Pickup time', oldPricePaise: 0, newPricePaise: 0, diffPaise: 0 }}
      onConfirm={() => {}}
    />,
  );
  expect(screen.getByText('Confirm change')).toBeTruthy();
});
