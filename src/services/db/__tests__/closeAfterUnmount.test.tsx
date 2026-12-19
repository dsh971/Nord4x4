import { render } from '@testing-library/react-native';
import { useEffect } from 'react';

import { checkpoint } from '../schema';
import { openTestDatabase } from '../testing/openTestDatabase';

type TestDatabase = Awaited<ReturnType<typeof openTestDatabase>>['db'];

const unmountReads: string[] = [];

function ReadsOnUnmount({ db }: { db: TestDatabase }) {
  useEffect(
    () => () => {
      try {
        db.select().from(checkpoint).all();
        unmountReads.push('read');
      } catch (error) {
        unmountReads.push(`failed: ${String(error)}`);
      }
    },
    [db],
  );
  return null;
}

describe('test databases', () => {
  it('stay open while a component still mounted at the end of a test unmounts', async () => {
    const { db } = await openTestDatabase();
    await render(<ReadsOnUnmount db={db} />);
  });

  it('closed only after that unmount read', () => {
    expect(unmountReads).toEqual(['read']);
  });
});
