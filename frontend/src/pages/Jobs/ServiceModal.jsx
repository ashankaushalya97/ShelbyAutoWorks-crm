import { useEffect } from 'react';
import { Form, Input, InputNumber, Modal } from 'antd';

// Add or edit one service on a job. Calls onSave(service); the parent saves the job.
export default function ServiceModal({ open, service, onClose, onSave, saving }) {
  const [form] = Form.useForm();

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    if (service) form.setFieldsValue(service);
  }, [open, service]);

  return (
    <Modal
      open={open}
      title={service ? 'Edit service' : 'Add service'}
      okText={service ? 'Save' : 'Add service'}
      onOk={() => form.submit()}
      confirmLoading={saving}
      onCancel={onClose}
      destroyOnClose
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{ quantity: 1 }}
        onFinish={(values) => onSave({ ...service, ...values })}
      >
        <Form.Item name="name" label="Service / repair" rules={[{ required: true }]}>
          <Input placeholder="e.g. Brake service" />
        </Form.Item>
        <Form.Item name="description" label="Details">
          <Input placeholder="Optional" />
        </Form.Item>
        <Form.Item name="quantity" label="Quantity" rules={[{ required: true }]}>
          <InputNumber min={1} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="price" label="Price (LKR)" rules={[{ required: true }]}>
          <InputNumber min={0} style={{ width: '100%' }} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
