import { useState, useEffect } from 'react';
import { useSelector } from 'react-redux';
import { Row, Col, DatePicker, Select, Statistic, Card } from 'antd';
import dayjs from 'dayjs';
import { request } from '@/request';
import { selectListItems } from '@/redux/crud/selectors';
import { fields } from './config';

const fmt = (n) => `LKR ${Number(n || 0).toLocaleString('en-LK', { minimumFractionDigits: 2 })}`;

// Month + category filters for the expense list, with the total for the
// current filters. `filters` is { month?: 'YYYY-MM', category?: string }.
export default function ExpenseFilterBar({ filters, onChange }) {
  const [summary, setSummary] = useState({ total: 0, count: 0 });
  const { result: listResult } = useSelector(selectListItems);

  // Refetch whenever the list reloads — covers filter changes and create/edit/delete
  useEffect(() => {
    request.summary({ entity: 'expense', options: filters }).then((res) => {
      if (res?.success) setSummary(res.result);
    });
  }, [listResult]);

  const periodLabel = filters.month ? dayjs(filters.month).format('MMMM YYYY') : 'all time';

  return (
    <Card size="small" style={{ marginBottom: 16 }}>
      <Row gutter={[16, 16]} align="middle" justify="space-between">
        <Col>
          <Row gutter={[8, 8]}>
            <Col>
              <DatePicker
                picker="month"
                placeholder="All months"
                value={filters.month ? dayjs(filters.month) : null}
                onChange={(d) =>
                  onChange({ ...filters, month: d ? d.format('YYYY-MM') : undefined })
                }
              />
            </Col>
            <Col>
              <Select
                allowClear
                placeholder="All categories"
                style={{ minWidth: 160 }}
                options={fields.category.options}
                value={filters.category}
                onChange={(category) => onChange({ ...filters, category })}
              />
            </Col>
          </Row>
        </Col>
        <Col>
          <Statistic
            title={`Total — ${periodLabel} (${summary.count} ${
              summary.count === 1 ? 'entry' : 'entries'
            })`}
            value={fmt(summary.total)}
          />
        </Col>
      </Row>
    </Card>
  );
}
