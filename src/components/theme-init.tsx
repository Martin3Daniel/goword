import { ThemeInitScript } from '@/lib/theme';

export default function ThemeInit() {
  return <script dangerouslySetInnerHTML={{ __html: ThemeInitScript() }} />;
}