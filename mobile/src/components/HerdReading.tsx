import React from 'react';
import { AppText, Card } from './UI';

export function HerdReading({ reading }: { reading?: { text: string; source: string } | null }) {
  if (!reading) return null;
  return (
    <Card>
      <AppText weight="bold">نص الرواية</AppText>
      <AppText>{reading.text}</AppText>
      <AppText>{reading.source}</AppText>
    </Card>
  );
}
