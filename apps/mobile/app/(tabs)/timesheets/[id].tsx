import { Redirect, useLocalSearchParams } from 'expo-router';
import { TimesheetEditor } from '@/components/TimesheetEditor';
import { useAuth } from '@/lib/auth';

/** A specific period: editable while draft/rejected, read-only otherwise (M3/M4). */
export default function TimesheetById() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { status } = useAuth();
  if (status === 'signedOut') return <Redirect href="/login" />;
  return <TimesheetEditor key={id} id={id} />;
}
