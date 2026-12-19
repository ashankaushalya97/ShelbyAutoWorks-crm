import { useState } from 'react';
import { Form, Input, Button, Row, Col, Modal, Space } from 'antd';
import { CarOutlined } from '@ant-design/icons';
import { request } from '@/request';

// Adds a vehicle for `clientId` without leaving the current form.
// Calls onCreated(vehicle) after it is saved.
export default function QuickAddVehicleModal({ open, clientId, onClose, onCreated }) {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);

  const close = () => {
    form.resetFields();
    onClose();
  };

  const handleAddVehicle = async (values) => {
    if (!clientId) return;
    setSaving(true);
    const data = await request.create({
      entity: 'vehicle',
      jsonData: { ...values, customer: clientId },
    });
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
          <CarOutlined /> Add New Vehicle
        </>
      }
      open={open}
      onCancel={close}
      footer={null}
      destroyOnClose
    >
      <Form form={form} layout="vertical" onFinish={handleAddVehicle}>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item name="make" label="Make" rules={[{ required: true }]}>
              <Input placeholder="e.g. Toyota" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="model" label="Model" rules={[{ required: true }]}>
              <Input placeholder="e.g. Hilux" />
            </Form.Item>
          </Col>
        </Row>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item name="licensePlate" label="Licence Plate" rules={[{ required: true }]}>
              <Input placeholder="ABC-1234" style={{ textTransform: 'uppercase' }} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="year" label="Year">
              <Input placeholder="e.g. 2019" />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item style={{ marginBottom: 0, textAlign: 'right' }}>
          <Space>
            <Button onClick={close}>Cancel</Button>
            <Button type="primary" htmlType="submit" loading={saving}>
              Save Vehicle
            </Button>
          </Space>
        </Form.Item>
      </Form>
    </Modal>
  );
}
