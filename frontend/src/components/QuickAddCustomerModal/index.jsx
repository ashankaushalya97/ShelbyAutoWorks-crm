import { useState } from 'react';
import { Form, Input, Button, Row, Col, Modal, Space } from 'antd';
import { UserAddOutlined } from '@ant-design/icons';
import { request } from '@/request';
import { sriLankanPhoneRule } from '@/utils/phone';

// Adds a customer without leaving the current form. Calls onCreated(customer) after it is saved.
export default function QuickAddCustomerModal({ open, onClose, onCreated }) {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);

  const close = () => {
    form.resetFields();
    onClose();
  };

  const handleAddCustomer = async (values) => {
    setSaving(true);
    const data = await request.create({ entity: 'client', jsonData: values });
    setSaving(false);
    if (data?.success && data?.result) {
      form.resetFields();
      onCreated(data.result);
    }
  };

  return (
    <Modal
      title={
        <>
          <UserAddOutlined /> Add New Customer
        </>
      }
      open={open}
      onCancel={close}
      footer={null}
      destroyOnClose
    >
      <Form form={form} layout="vertical" onFinish={handleAddCustomer}>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item name="firstName" label="First Name" rules={[{ required: true }]}>
              <Input placeholder="First name" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="lastName" label="Last Name" rules={[{ required: true }]}>
              <Input placeholder="Last name" />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="phone" label="Phone" rules={[{ required: true }, sriLankanPhoneRule]}>
          <Input placeholder="077 123 4567" />
        </Form.Item>
        <Form.Item name="email" label="Email (optional)">
          <Input placeholder="email@example.com" />
        </Form.Item>
        <Form.Item style={{ marginBottom: 0, textAlign: 'right' }}>
          <Space>
            <Button onClick={close}>Cancel</Button>
            <Button type="primary" htmlType="submit" loading={saving}>
              Save Customer
            </Button>
          </Space>
        </Form.Item>
      </Form>
    </Modal>
  );
}
