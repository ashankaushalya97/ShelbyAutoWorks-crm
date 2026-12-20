import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Card, Input, Select, Space, Table, Tag, Typography } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { request } from '@/request';
import { JOB_STATUS, formatLKR } from '@/utils/jobRules';
import OpenJobModal from './OpenJobModal';

// Vehicles in the workshop. /jobs?vehicle=<id> shows one vehicle's visit history.
export default function Jobs() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const vehicleId = searchParams.get('vehicle');

  // All jobs, newest first; narrow with the status filter
  const [statuses, setStatuses] = useState([]);
  const [q, setQ] = useState('');
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [openModal, setOpenModal] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ items: '200' });
    if (statuses.length) params.set('status', statuses.join(','));
    if (vehicleId) params.set('vehicle', vehicleId);
    if (q.trim()) params.set('q', q.trim());
    const res = await request.get({ entity: `job/list?${params}` });
    if (res?.success) setJobs(res.result);
    setLoading(false);
  }, [statuses, vehicleId, q]);

  useEffect(() => {
    load();
  }, [load]);

  const columns = [
    { title: 'Job No.', dataIndex: 'jobNumber', key: 'jobNumber' },
    {
      title: 'Plate',
      key: 'plate',
      render: (_, j) => <strong>{j.vehicle?.licensePlate}</strong>,
    },
    {
      title: 'Vehicle',
      key: 'vehicle',
      render: (_, j) => [j.vehicle?.make, j.vehicle?.model].filter(Boolean).join(' '),
    },
    { title: 'Customer', key: 'client', render: (_, j) => j.client?.name },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (s) => <Tag color={JOB_STATUS[s]?.color}>{JOB_STATUS[s]?.label || s}</Tag>,
    },
    {
      title: 'Opened',
      dataIndex: 'openedAt',
      key: 'openedAt',
      render: (d) => (d ? dayjs(d).format('DD MMM YYYY') : ''),
    },
    {
      title: 'Unsettled parts',
      dataIndex: 'unsettledTotal',
      key: 'unsettledTotal',
      align: 'right',
      render: (n) => (n ? <Typography.Text type="warning">{formatLKR(n)}</Typography.Text> : ''),
    },
  ];

  const vehicleLabel = vehicleId && jobs[0]?.vehicle?.licensePlate;

  return (
    <Card
      title={vehicleId ? `Jobs for ${vehicleLabel || 'this vehicle'}` : 'Jobs'}
      extra={
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setOpenModal(true)}>
          Open job
        </Button>
      }
    >
      <Space wrap style={{ marginBottom: 16 }}>
        <Select
          mode="multiple"
          allowClear
          placeholder="All statuses"
          style={{ minWidth: 280 }}
          value={statuses}
          onChange={setStatuses}
          options={Object.entries(JOB_STATUS).map(([value, { label }]) => ({ value, label }))}
        />
        <Input.Search
          allowClear
          placeholder="Job no., plate or customer"
          onSearch={setQ}
          style={{ width: 260 }}
        />
        {vehicleId && <Button onClick={() => setSearchParams({})}>Show all vehicles</Button>}
      </Space>

      <Table
        rowKey="_id"
        columns={columns}
        dataSource={jobs}
        loading={loading}
        pagination={{ pageSize: 20 }}
        scroll={{ x: true }}
        onRow={(job) => ({
          onClick: () => navigate(`/jobs/${job._id}`),
          style: { cursor: 'pointer' },
        })}
      />

      <OpenJobModal
        open={openModal}
        onClose={() => setOpenModal(false)}
        onOpened={(job) => {
          setOpenModal(false);
          navigate(`/jobs/${job._id}`);
        }}
      />
    </Card>
  );
}
