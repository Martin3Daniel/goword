import { allBooks } from '@/services/books';
import ReadScreen from './read-screen';

export function generateStaticParams() {
  return allBooks().flatMap((book) =>
    Array.from({ length: book.chapters }, (_, index) => ({
      ref: `${book.name} ${index + 1}`,
    })),
  );
}

export default function ReadPage() {
  return <ReadScreen />;
}