import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  AutoComplete,
  Button,
  Card,
  DatePicker,
  Popconfirm,
  Segmented,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import { request } from '@/request';
import { selectIsAdmin } from '@/redux/auth/selectors';
import { formatLKR } from '@/utils/jobRules';

// Outside parts bought on credit from parts shops: what the garage owes, per shop.
// Tracked only — never on the customer's bill, never an expense.
export default function VendorBills() {
  const isAdmin = useSelector(selectIsAdmin);
  const [status, setStatus] = useState('unsettled');
  const [vendor, setVendor] = useState('');
  const [range, setRange] = useState(null);
  const [bills, setBills] = useState([]);
  const [summary, setSummary] = useState({ unsettledTotal: 0, byVendor: [] });
  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ status });
    if (vendor) params.set('vendor', vendor);
    if (range) {
      params.set('from', range[0].format('YYYY-MM-DD'));
      params.set('to', range[1].format('YYYY-MM-DD'));
    }
    const [list, sum] = await Promise.all([
      request.get({ entity: `vendorbill/list?${params}` }),
      request.get({ entity: `vendorbill/summary?${params}` }),
    ]);
    if (list?.success) setBills(list.result);
    if (sum?.success) setSummary(sum.result);
    setLoading(false);
  }, [status, vendor, range]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    request.get({ entity: 'vendorbill/vendors' }).then((res) => {
      if (res?.success) setVendors(res.result);
    });
  }, []);

  const act = async (path, bill) => {
    const res = await request.patch({ entity: `vendorbill/${path}/${bill._id}`, jsonData: {} });
    if (res?.success) load();
  };

  const remove = async (bill) => {
    const res = await request.delete({ entity: 'vendorbill', id: bill._id });
    if (res?.success) load();
  };

  const columns = [
    {
      title: 'Date',
      dataIndex: 'billDate',
      key: 'billDate',
      render: (d) => dayjs(d).format('DD MMM YYYY'),
    },
    { title: 'Shop', dataIndex: 'vendor', key: 'vendor' },
    { title: 'Part', dataIndex: 'description', key: 'description' },
    { title: 'Shop bill no.', dataIndex: 'reference', key: 'reference' },
    { title: 'Amount', dataIndex: 'amount', key: 'amount', align: 'right', render: formatLKR },
    {
      title: 'Job',
      key: 'job',
      render: (_, b) =>
        b.job && (
          <Space direction="vertical" size={0}>
            <Link to={`/jobs/${b.job._id}`}>{b.job.jobNumber}</Link>
            <Typography.Text type="secondary">
              {b.job.vehicle?.licensePlate} · {b.job.client?.name}
            </Typography.Text>
          </Space>
        ),
    },
    {
      title: 'Customer paid',
      key: 'customerPaid',
      render: (_, b) => (b.customerPaid ? <Tag color="green">Paid</Tag> : <Tag>Not yet</Tag>),
    },
    {
      title: 'Shop paid?',
      dataIndex: 'status',
      key: 'status',
      render: (s) =>
        s === 'settled' ? <Tag color="green">Settled</Tag> : <Tag color="orange">Unsettled</Tag>,
    },
    {
      title: '',
      key: 'actions',
      align: 'right',
      render: (_, b) => (
        <Space wrap>
          {b.status === 'unsettled' ? (
            <Popconfirm title="Mark as paid in full?" onConfirm={() => act('settle', b)}>
              <Button size="small" type="primary">
                Settle
              </Button>
            </Popconfirm>
          ) : (
            isAdmin && (
              <Popconfirm title="Mark as unsettled again?" onConfirm={() => act('unsettle', b)}>
                <Button size="small">Un-settle</Button>
              </Popconfirm>
            )
          )}
          {isAdmin && b.job?.status !== 'billed' && b.job?.status !== 'cancelled' && (
            <Popconfirm title="Delete this shop bill?" onConfirm={() => remove(b)}>
              <Button size="small" danger>
                Delete
              </Button>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  return (
    <Card title="Vendor bills (outside parts)">
      <Space wrap align="start" size="large" style={{ marginBottom: 16 }}>
        <Statistic
          title="Total owed to shops"
          value={formatLKR(summary.unsettledTotal)}
          valueStyle={summary.unsettledTotal ? { color: '#d46b08' } : undefined}
        />
        {summary.byVendor.length > 0 && (
          <Space wrap>
            {summary.byVendor.map((v) => (
              <Tag
                key={v.vendor}
                color="orange"
                style={{ cursor: 'pointer' }}
                onClick={() => setVendor(v.vendor)}
              >
                {v.vendor}: {formatLKR(v.unsettledTotal)} ({v.count})
              </Tag>
            ))}
          </Space>
        )}
      </Space>

      <Space wrap style={{ marginBottom: 16, display: 'flex' }}>
        <Segmented
          value={status}
          onChange={setStatus}
          options={[
            { label: 'Unsettled', value: 'unsettled' },
            { label: 'Settled', value: 'settled' },
            { label: 'All', value: 'all' },
          ]}
        />
        <AutoComplete
          allowClear
          style={{ width: 220 }}
          placeholder="All shops"
          value={vendor}
          options={vendors.map((v) => ({ value: v }))}
          filterOption={(input, option) => option.value.toLowerCase().includes(input.toLowerCase())}
          onSelect={setVendor}
          onChange={(v) => !v && setVendor('')}
        />
        <DatePicker.RangePicker value={range} onChange={setRange} allowClear />
      </Space>

      <Table
        rowKey="_id"
        columns={columns}
        dataSource={bills}
        loading={loading}
        pagination={{ pageSize: 20 }}
        scroll={{ x: true }}
        locale={{ emptyText: status === 'unsettled' ? 'Nothing owed to shops' : 'No vendor bills' }}
      />
    </Card>
  );
}
