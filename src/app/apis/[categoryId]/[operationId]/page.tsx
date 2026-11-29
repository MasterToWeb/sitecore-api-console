import { notFound } from 'next/navigation';
import { OperationView } from '@/components/operations/operation-view';
import { getOperation, type FormValues } from '@/lib/api-registry';

export default async function OperationPage({
  params,
  searchParams,
}: {
  params: Promise<{ categoryId: string; operationId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { categoryId, operationId } = await params;
  const operation = getOperation(categoryId, operationId);
  if (!operation) notFound();

  // Allow prefilling fields via query string, e.g. ?taskId=...
  const query = await searchParams;
  const initialValues: FormValues = {};
  for (const field of operation.fields) {
    const value = query[field.name];
    if (typeof value === 'string') initialValues[field.name] = value;
  }

  return <OperationView key={`${categoryId}/${operationId}`} categoryId={categoryId} operationId={operationId} initialValues={initialValues} />;
}
