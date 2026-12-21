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
import {
  PlusOutlined,
  EditOutlined,
  FileDoneOutlined,
  PrinterOutlined,
  DollarOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { request } from '@/request';
import { selectIsAdmin } from '@/redux/auth/selectors';
import { JOB_STATUS, nextStatuses, formatLKR } from '@/utils/jobRules';
import ServiceModal from './ServiceModal';
import VendorBillModal from './VendorBillModal';
import RecordPaymentModal from '@/components/RecordPaymentModal';
import calculate from '@/utils/calculate';
import { API_BASE_URL } from '@/config/serverApiConfig';
import storePersist from '@/redux/storePersist';

const STATUS_ACTIONS = {
  waiting_parts: { label: 'Waiting for parts' },
  completed: { label: 'Mark completed', type: 'primary' },
  open: { label: 'Re-open' },
  cancelled: { label: 'Cancel job', danger: true, confirm: 'Cancel this job?' },
};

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
  const [bill, setBill] = useState(null);
  const [paymentOpen, setPaymentOpen] = useState(false);

  const load = useCallback(async () => {
    const res = await request.get({ entity: `job/read/${id}` });
    if (res?.success) {
      setJob(res.result);
      // The customer's bill, once the job is billed: status, paid and balance
      const billRes = res.result.invoice
        ? await request.get({ entity: `invoice/read/${res.result.invoice}` })
        : null;
      setBill(billRes?.success ? billRes.result : null);
    }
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
  const billDue = bill ? calculate.sub(bill.total, bill.discount || 0) : 0;
  const billBalance = bill ? calculate.sub(billDue, bill.credit || 0) : 0;
  const printBill = () => {
    const token = storePersist.get('auth')?.current?.token;
    window.open(`${API_BASE_URL}invoice/print/${bill._id}?token=${token}`, '_blank');
  };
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
    { title: 'Part', dataIndex: 'description', key: 'description' },
    { title: 'Shop', dataIndex: 'vendor', key: 'vendor' },
    { title: 'Shop bill no.', dataIndex: 'reference', key: 'reference' },
    {
      title: 'Date',
      dataIndex: 'billDate',
      key: 'billDate',
      render: (d) => dayjs(d).format('DD MMM YYYY'),
    },
    { title: 'Amount', dataIndex: 'amount', key: 'amount', align: 'right', render: formatLKR },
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

      {bill && (
        <Card
          title={
            <Space wrap>
              <span>Customer's bill · {bill.invoiceNumber}</span>
              <Tag color={bill.status === 'paid' ? 'green' : 'gold'}>{bill.status}</Tag>
            </Space>
          }
          extra={
            <Space wrap>
              {billBalance > 0 && !['cancelled', 'refunded'].includes(bill.status) && (
                <Button
                  type="primary"
                  icon={<DollarOutlined />}
                  onClick={() => setPaymentOpen(true)}
                >
                  Record payment
                </Button>
              )}
              <Button icon={<PrinterOutlined />} onClick={printBill}>
                Print bill
              </Button>
            </Space>
          }
        >
          <Row gutter={[16, 16]}>
            <Col xs={8}>
              <Statistic title="Bill total" value={formatLKR(billDue)} />
            </Col>
            <Col xs={8}>
              <Statistic title="Paid" value={formatLKR(bill.credit)} />
            </Col>
            <Col xs={8}>
              <Statistic
                title="Balance"
                value={formatLKR(billBalance)}
                valueStyle={billBalance > 0 ? { color: '#d46b08' } : { color: '#3f8600' }}
              />
            </Col>
          </Row>
        </Card>
      )}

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
          dataSource={job.vendorBills}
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
      <RecordPaymentModal
        open={paymentOpen}
        invoice={bill}
        onClose={() => setPaymentOpen(false)}
        onRecorded={() => {
          setPaymentOpen(false);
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
