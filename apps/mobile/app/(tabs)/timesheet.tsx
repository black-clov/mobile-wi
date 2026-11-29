import { useTranslation } from 'react-i18next';
import { Text } from 'react-native';
import { TimesheetEditor, useTimesheetList } from '@/components/TimesheetEditor';
import { Card, ErrorView, Loading, Screen, type } from '@/components/ui';

/** M3: the current period's timesheet (created automatically, TS-01). */
export default function TimesheetTab() {
  const { t } = useTranslation();
  const list = useTimesheetList();
  if (list.isLoading) return <Loading />;
  if (list.error) return <ErrorView onRetry={() => void list.refetch()} />;
  const current = list.data?.current;
  if (!current) {
    return (
      <Screen>
        <Text style={type.h1}>{t('timesheet.title')}</Text>
        <Card>
          <Text style={type.body}>{t('timesheet.noAssignment')}</Text>
        </Card>
      </Screen>
    );
  }
  return <TimesheetEditor id={current.id} />;
}
