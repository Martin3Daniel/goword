import { Suspense } from 'react';
import LearnsPage from './learns-page';

export default function LearnsRoute() {
  return (
    <Suspense fallback={null}>
      <LearnsPage />
    </Suspense>
  );
}