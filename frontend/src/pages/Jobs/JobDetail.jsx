import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Space,
  Statistic,
  Row,
  Col,
  Table,
  Tag,
  Typography,
} from 'antd';
import { PlusOutlined, EditOutlined, FileDoneOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { request } from '@/request';
import calculate from '@/utils/calculate';
import { selectIsAdmin } from '@/redux/auth/selectors';
import { JOB_STATUS, nextStatuses, formatLKR } from '@/utils/jobRules';
import ServiceModal from './ServiceModal';
import VendorBillModal from './VendorBillModal';

const STATUS_ACTIONS = {
  waiting_parts: { label: 'Waiting for parts' },
  completed: { label: 'Mark completed', type: 'primary' },
  open: { label: 'Re-open' },
  cancelled: { label: 'Cancel job', danger: true, confirm: 'Cancel this job?' },
};

// The job's parts grouped by shop (names matched ignoring case/spaces), in the order
// each shop first appears. A shop with more than one part gets a total row after its parts.
const partRowsByShop = (bills = []) => {
  const shops = new Map();
  for (const b of bills) {
    const key = (b.vendor || '').trim().toLowerCase();
    const shop = shops.get(key) || { key, vendor: b.vendor, bills: [], total: 0, owed: 0 };
    shop.bills.push(b);
    shop.total = calculate.add(shop.total, b.amount);
    if (b.status === 'unsettled') shop.owed = calculate.add(shop.owed, b.amount);
    shops.set(key, shop);
  }
  return [...shops.values()].flatMap((shop) =>
    shop.bills.length > 1
      ? [
          ...shop.bills,
          {
            _id: `shop-total-${shop.key}`,
            isShopTotal: true,
            vendor: shop.vendor,
            count: shop.bills.length,
            amount: shop.total,
            owed: shop.owed,
            unsettledBills: shop.bills.filter((b) => b.status === 'unsettled'),
          },
        ]
      : shop.bills
  );
};

// Shop total rows: the label spans the first four columns
const spanLabel = (r) => (r.isShopTotal ? { colSpan: 0 } : {});

function DetailsModal({ open, job, onClose, onSave, saving }) {
  const [form] = Form.useForm();
  useEffect(() => {
    if (open)
      form.setFieldsValue({ mileage: job.mileage, complaint: job.complaint, notes: job.notes });
  }, [open]);
  return (
    <Modal
      open={open}
      title="Edit job details"
      okText="Save"
      onOk={() => form.submit()}
      confirmLoading={saving}
      onCancel={onClose}
      destroyOnClose
    >
      <Form form={form} layout="vertical" onFinish={onSave}>
        <Form.Item name="mileage" label="Mileage (km)">
          <InputNumber min={0} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="complaint" label="Customer's complaint">
          <Input.TextArea rows={2} />
        </Form.Item>
        <Form.Item name="notes" label="Notes (printed on the bill)">
          <Input.TextArea rows={2} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

export default function JobDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isAdmin = useSelector(selectIsAdmin);

  const [job, setJob] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [billing, setBilling] = useState(false);
  const [serviceModal, setServiceModal] = useState({ open: false, index: null });
  const [partModal, setPartModal] = useState({ open: false, bill: null });
  const [detailsOpen, setDetailsOpen] = useState(false);

  const load = useCallback(async () => {
    const res = await request.get({ entity: `job/read/${id}` });
    if (res?.success) setJob(res.result);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const updateJob = async (changes) => {
    setSaving(true);
    const res = await request.patch({ entity: `job/update/${id}`, jsonData: changes });
    setSaving(false);
    if (res?.success) await load();
    return res?.success;
  };

  const saveService = async (service) => {
    const services = [...job.services];
    if (serviceModal.index === null) services.push(service);
    else services[serviceModal.index] = service;
    if (await updateJob({ services })) setServiceModal({ open: false, index: null });
  };

  const removeService = (index) =>
    updateJob({ services: job.services.filter((_, i) => i !== index) });

  const vendorAction = async (path, bill) => {
    const res = await request.patch({ entity: `vendorbill/${path}/${bill._id}`, jsonData: {} });
    if (res?.success) load();
  };

  // Settles each of the shop's unpaid parts on this job, then reloads
  const settleShop = async (row) => {
    await Promise.all(
      row.unsettledBills.map((b) =>
        request.patch({ entity: `vendorbill/settle/${b._id}`, jsonData: {} })
      )
    );
    load();
  };

  const removePart = async (bill) => {
    const res = await request.delete({ entity: 'vendorbill', id: bill._id });
    if (res?.success) load();
  };

  const createBill = async () => {
    if (billing) return; // ignore a second click while the first is in flight
    setBilling(true);
    const res = await request.post({ entity: `job/bill/${id}`, jsonData: {} });
    setBilling(false);
    if (res?.success) navigate(`/invoice/read/${res.result._id}`);
    else load();
  };

  if (loading) return <Card loading />;
  if (!job) return <Alert type="error" message="Job not found" />;

  const editable = !['billed', 'cancelled'].includes(job.status);
  const vehicle = job.vehicle || {};

  const serviceColumns = [
    { title: 'Service / repair', dataIndex: 'name', key: 'name' },
    { title: 'Details', dataIndex: 'description', key: 'description' },
    { title: 'Qty', dataIndex: 'quantity', key: 'quantity', align: 'right' },
    { title: 'Price', dataIndex: 'price', key: 'price', align: 'right', render: formatLKR },
    {
      title: 'Total',
      key: 'total',
      align: 'right',
      render: (_, s) => formatLKR((s.quantity ?? 1) * s.price),
    },
    ...(editable
      ? [
          {
            title: '',
            key: 'actions',
            align: 'right',
            render: (_, s, index) => (
              <Space>
                <Button size="small" onClick={() => setServiceModal({ open: true, index })}>
                  Edit
                </Button>
                <Popconfirm title="Remove this service?" onConfirm={() => removeService(index)}>
                  <Button size="small" danger>
                    Remove
                  </Button>
                </Popconfirm>
              </Space>
            ),
          },
        ]
      : []),
  ];

  const partColumns = [
    {
      title: 'Part',
      dataIndex: 'description',
      key: 'description',
      onCell: (r) => (r.isShopTotal ? { colSpan: 4 } : {}),
      render: (d, r) =>
        r.isShopTotal ? (
          <Typography.Text strong>
            Total for {r.vendor} ({r.count} parts)
          </Typography.Text>
        ) : (
          d
        ),
    },
    { title: 'Shop', dataIndex: 'vendor', key: 'vendor', onCell: spanLabel },
    { title: 'Shop bill no.', dataIndex: 'reference', key: 'reference', onCell: spanLabel },
    {
      title: 'Date',
      dataIndex: 'billDate',
      key: 'billDate',
      onCell: spanLabel,
      render: (d) => dayjs(d).format('DD MMM YYYY'),
    },
    {
      title: 'Amount',
      dataIndex: 'amount',
      key: 'amount',
      align: 'right',
      render: (n, r) =>
        r.isShopTotal ? <Typography.Text strong>{formatLKR(n)}</Typography.Text> : formatLKR(n),
    },
    {
      title: 'Shop paid?',
      dataIndex: 'status',
      key: 'status',
      render: (s, r) => {
        if (r.isShopTotal)
          return r.owed ? (
            <Typography.Text type="warning">Owed {formatLKR(r.owed)}</Typography.Text>
          ) : (
            <Tag color="green">All settled</Tag>
          );
        return s === 'settled' ? (
          <Tag color="green">Settled</Tag>
        ) : (
          <Tag color="orange">Unsettled</Tag>
        );
      },
    },
    {
      title: '',
      key: 'actions',
      align: 'right',
      render: (_, b) =>
        b.isShopTotal ? (
          b.unsettledBills.length > 0 && (
            <Popconfirm
              title={`Mark ${
                b.unsettledBills.length === 1
                  ? 'the unpaid part'
                  : `all ${b.unsettledBills.length} unpaid parts`
              } from ${b.vendor} as paid in full?`}
              onConfirm={() => settleShop(b)}
            >
              <Button size="small" type="primary">
                Settle all
              </Button>
            </Popconfirm>
          )
        ) : (
          <Space wrap>
            {b.status === 'unsettled' ? (
              <Popconfirm
                title="Mark this shop bill as paid in full?"
                onConfirm={() => vendorAction('settle', b)}
              >
                <Button size="small" type="primary">
                  Settle
                </Button>
              </Popconfirm>
            ) : (
              isAdmin && (
                <Popconfirm
                  title="Mark as unsettled again?"
                  onConfirm={() => vendorAction('unsettle', b)}
                >
                  <Button size="small">Un-settle</Button>
                </Popconfirm>
              )
            )}
            {editable && (
              <Button size="small" onClick={() => setPartModal({ open: true, bill: b })}>
                Edit
              </Button>
            )}
            {editable && isAdmin && (
              <Popconfirm title="Remove this part from the job?" onConfirm={() => removePart(b)}>
                <Button size="small" danger>
                  Remove
                </Button>
              </Popconfirm>
            )}
          </Space>
        ),
    },
  ];

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Card
        title={
          <Space wrap>
            <span>{job.jobNumber}</span>
            <Tag color={JOB_STATUS[job.status]?.color}>{JOB_STATUS[job.status]?.label}</Tag>
          </Space>
        }
        extra={
          <Space wrap>
            {nextStatuses(job.status).map((to) => {
              const action = STATUS_ACTIONS[to];
              const button = (
                <Button
                  key={to}
                  type={action.type}
                  danger={action.danger}
                  loading={saving}
                  onClick={action.confirm ? undefined : () => updateJob({ status: to })}
                >
                  {action.label}
                </Button>
              );
              return action.confirm ? (
                <Popconfirm
                  key={to}
                  title={action.confirm}
                  onConfirm={() => updateJob({ status: to })}
                >
                  {button}
                </Popconfirm>
              ) : (
                button
              );
            })}
            {job.status === 'completed' && (
              <Popconfirm
                title="Create the customer's bill?"
                description="The bill lists this job's services. Outside parts are not billed — they stay here to settle with the shops."
                onConfirm={createBill}
              >
                <Button
                  type="primary"
                  icon={<FileDoneOutlined />}
                  loading={billing}
                  disabled={billing}
                >
                  Create bill
                </Button>
              </Popconfirm>
            )}
            {job.invoice && (
              <Link to={`/invoice/read/${job.invoice}`}>
                <Button type="primary">View bill</Button>
              </Link>
            )}
          </Space>
        }
      >
        <Descriptions column={{ xs: 1, sm: 2, md: 3 }} size="small">
          <Descriptions.Item label="Vehicle">
            <strong>{vehicle.licensePlate}</strong>&nbsp;
            {[vehicle.make, vehicle.model, vehicle.year && `(${vehicle.year})`]
              .filter(Boolean)
              .join(' ')}
          </Descriptions.Item>
          <Descriptions.Item label="Customer">
            {job.client?.name} {job.client?.phone && `· ${job.client.phone}`}
          </Descriptions.Item>
          <Descriptions.Item label="Opened">
            {dayjs(job.openedAt).format('DD MMM YYYY')}
          </Descriptions.Item>
          <Descriptions.Item label="Mileage">
            {job.mileage != null ? `${job.mileage.toLocaleString('en-LK')} km` : '—'}
          </Descriptions.Item>
          <Descriptions.Item label="Complaint">{job.complaint || '—'}</Descriptions.Item>
          <Descriptions.Item label="Notes">{job.notes || '—'}</Descriptions.Item>
        </Descriptions>
        {editable && (
          <Button size="small" icon={<EditOutlined />} onClick={() => setDetailsOpen(true)}>
            Edit details
          </Button>
        )}
        {!editable && job.status === 'billed' && (
          <Typography.Paragraph type="secondary" style={{ marginTop: 12, marginBottom: 0 }}>
            This job is billed. Correct prices on the bill; shop bills can still be settled here.
          </Typography.Paragraph>
        )}
      </Card>

      <Card
        title="Services"
        extra={
          editable && (
            <Button
              icon={<PlusOutlined />}
              onClick={() => setServiceModal({ open: true, index: null })}
            >
              Add service
            </Button>
          )
        }
      >
        <Table
          rowKey={(s, i) => s._id || i}
          columns={serviceColumns}
          dataSource={job.services}
          pagination={false}
          scroll={{ x: true }}
          locale={{ emptyText: 'No services yet' }}
        />
      </Card>

      <Card
        title="Outside parts (shop credit bills)"
        extra={
          editable && (
            <Button
              icon={<PlusOutlined />}
              onClick={() => setPartModal({ open: true, bill: null })}
            >
              Add part
            </Button>
          )
        }
      >
        <Table
          rowKey="_id"
          columns={partColumns}
          dataSource={partRowsByShop(job.vendorBills)}
          onRow={(r) => (r.isShopTotal ? { style: { background: '#fafafa' } } : {})}
          pagination={false}
          scroll={{ x: true }}
          locale={{ emptyText: 'No outside parts' }}
        />
      </Card>

      <Card>
        <Row gutter={[16, 16]}>
          <Col xs={24} md={8}>
            <Statistic title="Customer's bill (services)" value={formatLKR(job.servicesTotal)} />
          </Col>
          <Col xs={12} md={8}>
            <Statistic title="Outside parts (not billed)" value={formatLKR(job.partsTotal)} />
          </Col>
          <Col xs={12} md={8}>
            <Statistic
              title="Owed to shops"
              value={formatLKR(job.unsettledTotal)}
              valueStyle={job.unsettledTotal ? { color: '#d46b08' } : undefined}
            />
          </Col>
        </Row>
      </Card>

      <ServiceModal
        open={serviceModal.open}
        service={serviceModal.index === null ? null : job.services[serviceModal.index]}
        saving={saving}
        onClose={() => setServiceModal({ open: false, index: null })}
        onSave={saveService}
      />
      <VendorBillModal
        open={partModal.open}
        jobId={job._id}
        bill={partModal.bill}
        onClose={() => setPartModal({ open: false, bill: null })}
        onSaved={() => {
          setPartModal({ open: false, bill: null });
          load();
        }}
      />
      <DetailsModal
        open={detailsOpen}
        job={job}
        saving={saving}
        onClose={() => setDetailsOpen(false)}
        onSave={async (values) => {
          if (await updateJob(values)) setDetailsOpen(false);
        }}
      />
    </Space>
  );
}
