import Link from 'next/link';
import { EmptyState } from '@/components/ui/misc';

export default function NotFound() {
  return (
    <EmptyState
      title="Page not found"
      description="The API or page you're looking for doesn't exist."
      action={
        <Link href="/" className="text-sm font-medium text-sky-700 hover:underline">
          Back to dashboard
        </Link>
      }
    />
  );
}
