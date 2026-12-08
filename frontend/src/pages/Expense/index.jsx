import { useState } from 'react';
import dayjs from 'dayjs';
import CrudModule from '@/modules/CrudModule/CrudModule';
import DynamicForm from '@/forms/DynamicForm';
import { fields } from './config';
import ExpenseFilterBar from './ExpenseFilterBar';

export default function Expense() {
  const entity = 'expense';
  // Default to the current month, matching the P&L dashboard
  const [filters, setFilters] = useState({ month: dayjs().format('YYYY-MM') });

  // Drop cleared filters so they aren't sent as "undefined" in the query string
  const listOptions = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));

  const searchConfig = {
    displayLabels: ['description'],
    searchFields: 'description',
  };

  const Labels = {
    PANEL_TITLE: 'Expense',
    DATATABLE_TITLE: 'Expense List',
    ADD_NEW_ENTITY: 'Log Expense',
    ENTITY_NAME: 'Expense',
  };

  const config = {
    entity,
    ...Labels,
    fields,
    searchConfig,
    deleteModalLabels: ['description', 'amount'],
    listOptions,
    dataTableHeader: <ExpenseFilterBar filters={listOptions} onChange={setFilters} />,
  };

  return (
    <CrudModule
      createForm={<DynamicForm fields={fields} />}
      updateForm={<DynamicForm fields={fields} />}
      config={config}
    />
  );
}
