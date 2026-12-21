import { useEffect, useState } from 'react';
import { DatePicker, Form, Input, InputNumber, Modal, Radio, Select, Space, message } from 'antd';
import dayjs from 'dayjs';
import { request } from '@/request';
import calculate from '@/utils/calculate';
import { formatLKR } from '@/utils/jobRules';

// Records a customer payment against a bill: the full balance or a custom amount,
// with the payment method and date. Calls onRecorded() once saved.
export default function RecordPaymentModal({ open, invoice, onClose, onRecorded }) {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const [modes, setModes] = useState([]);
  const choice = Form.useWatch('choice', form);

  const balance = invoice
    ? calculate.sub(calculate.sub(invoice.total, invoice.discount || 0), invoice.credit || 0)
    : 0;

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    request.listAll({ entity: 'paymentmode' }).then((res) => {
      const list = res?.result || [];
      setModes(list);
      const preferred = list.find((m) => m.isDefault) || list[0];
      if (preferred) form.setFieldsValue({ paymentMode: preferred._id });
    });
  }, [open]);

  const onFinish = async ({ choice, amount, paymentMode, date, ref }) => {
    setSaving(true);
    const res = await request.post({
      entity: 'payment/create',
      jsonData: {
        invoice: invoice._id,
        client: invoice.client?._id || invoice.client,
        amount: choice === 'full' ? balance : amount,
        paymentMode,
        date: date.toISOString(),
        currency: invoice.currency,
        ref,
      },
    });
    setSaving(false);
    // The API answers over-payments with success: false (HTTP 202), which isn't shown otherwise
    if (res?.success) onRecorded();
    else if (res?.message) message.error(res.message);
  };

  return (
    <Modal
      open={open}
      title={invoice ? `Record payment · ${invoice.invoiceNumber || ''}` : 'Record payment'}
      okText="Record payment"
      onOk={() => form.submit()}
      confirmLoading={saving}
      onCancel={onClose}
      destroyOnClose
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{ choice: 'full', date: dayjs() }}
        onFinish={onFinish}
      >
        <Form.Item name="choice" label={`Amount (balance due ${formatLKR(balance)})`}>
          <Radio.Group>
            <Space direction="vertical">
              <Radio value="full">Paid in full — {formatLKR(balance)}</Radio>
              <Radio value="custom">Custom amount</Radio>
            </Space>
          </Radio.Group>
        </Form.Item>
        {choice === 'custom' && (
          <Form.Item
            name="amount"
            label="Amount received (LKR)"
            rules={[
              { required: true, message: 'Enter the amount received' },
              {
                type: 'number',
                min: 0.01,
                max: balance,
                message: `Between LKR 0.01 and ${formatLKR(balance)}`,
              },
            ]}
          >
            <InputNumber min={0} max={balance} style={{ width: '100%' }} autoFocus />
          </Form.Item>
        )}
        <Form.Item
          name="paymentMode"
          label="Payment method"
          rules={[{ required: true, message: 'Choose how the customer paid' }]}
        >
          <Select
            placeholder="Choose a payment method"
            options={modes.map((m) => ({ value: m._id, label: m.name }))}
          />
        </Form.Item>
        <Form.Item name="date" label="Date received" rules={[{ required: true }]}>
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="ref" label="Reference">
          <Input placeholder="Optional, e.g. card slip or transfer no." />
        </Form.Item>
      </Form>
    </Modal>
  );
}
