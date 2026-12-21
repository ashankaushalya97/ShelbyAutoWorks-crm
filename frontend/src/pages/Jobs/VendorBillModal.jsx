import { useEffect, useState } from 'react';
import { AutoComplete, DatePicker, Form, Input, InputNumber, Modal } from 'antd';
import dayjs from 'dayjs';
import { request } from '@/request';

// Add or edit an outside part bought on credit from a parts shop for this job.
export default function VendorBillModal({ open, jobId, bill, onClose, onSaved }) {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const [vendors, setVendors] = useState([]);

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    if (bill) form.setFieldsValue({ ...bill, billDate: dayjs(bill.billDate) });
    request.get({ entity: 'vendorbill/vendors' }).then((res) => {
      if (res?.success) setVendors(res.result);
    });
  }, [open, bill]);

  const onFinish = async (values) => {
    setSaving(true);
    const jsonData = { ...values, billDate: values.billDate?.toISOString() };
    const res = bill
      ? await request.patch({ entity: `vendorbill/update/${bill._id}`, jsonData })
      : await request.post({ entity: 'vendorbill/create', jsonData: { ...jsonData, job: jobId } });
    setSaving(false);
    if (res?.success) onSaved();
  };

  return (
    <Modal
      open={open}
      title={bill ? 'Edit outside part' : 'Add outside part'}
      okText={bill ? 'Save' : 'Add part'}
      onOk={() => form.submit()}
      confirmLoading={saving}
      onCancel={onClose}
      destroyOnClose
    >
      <Form form={form} layout="vertical" initialValues={{ billDate: dayjs() }} onFinish={onFinish}>
        <Form.Item name="vendor" label="Shop" rules={[{ required: true }]}>
          <AutoComplete
            options={vendors.map((v) => ({ value: v }))}
            filterOption={(input, option) =>
              option.value.toLowerCase().includes(input.toLowerCase())
            }
            placeholder="e.g. Lanka Auto Parts"
          />
        </Form.Item>
        <Form.Item name="description" label="Part" rules={[{ required: true }]}>
          <Input placeholder="e.g. Front brake pads" />
        </Form.Item>
        <Form.Item
          name="amount"
          label="Amount charged by the shop (LKR)"
          extra="Tracked as owed to the shop. Not added to the customer's bill."
          rules={[{ required: true }, { type: 'number', min: 0.01, message: 'Enter the amount' }]}
        >
          <InputNumber min={0} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="billDate" label="Shop bill date" rules={[{ required: true }]}>
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="reference" label="Shop bill / receipt no.">
          <Input placeholder="Optional" />
        </Form.Item>
      </Form>
    </Modal>
  );
}
