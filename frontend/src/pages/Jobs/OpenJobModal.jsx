import { useState } from 'react';
import { Button, Form, Input, InputNumber, Modal, Space } from 'antd';
import { CarOutlined } from '@ant-design/icons';
import AutoCompleteAsync from '@/components/AutoCompleteAsync';
import VehicleSelectAsync from '@/components/VehicleSelectAsync';
import QuickAddVehicleModal from '@/components/QuickAddVehicleModal';
import { request } from '@/request';

// Opens a job when a vehicle arrives: customer → one of their vehicles,
// mileage and what the customer reported. Calls onOpened(job).
export default function OpenJobModal({ open, onClose, onOpened }) {
  const [form] = Form.useForm();
  const clientId = Form.useWatch('client', form);
  const [saving, setSaving] = useState(false);
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [vehicleRefreshKey, setVehicleRefreshKey] = useState(0);

  const onFinish = async (values) => {
    setSaving(true);
    const res = await request.post({ entity: 'job/create', jsonData: values });
    setSaving(false);
    if (res?.success) {
      form.resetFields();
      onOpened(res.result);
    }
  };

  return (
    <Modal
      open={open}
      title="Open job"
      okText="Open job"
      onOk={() => form.submit()}
      confirmLoading={saving}
      onCancel={onClose}
      destroyOnClose
    >
      <Form form={form} layout="vertical" onFinish={onFinish} preserve={false}>
        <Form.Item name="client" label="Customer" rules={[{ required: true }]}>
          <AutoCompleteAsync
            entity={'client'}
            displayLabels={['name']}
            searchFields={'name'}
            onChange={(val) => {
              form.setFieldsValue({ client: val, vehicle: undefined });
            }}
          />
        </Form.Item>
        <Form.Item label="Vehicle" required>
          <Space.Compact style={{ width: '100%' }}>
            <Form.Item
              name="vehicle"
              noStyle
              rules={[{ required: true, message: 'Choose the vehicle' }]}
            >
              <VehicleSelectAsync
                clientId={clientId}
                refreshKey={vehicleRefreshKey}
                placeholder="Select vehicle"
              />
            </Form.Item>
            <Button
              icon={<CarOutlined />}
              disabled={!clientId}
              onClick={() => setVehicleModalOpen(true)}
              title="Add new vehicle"
            />
          </Space.Compact>
        </Form.Item>
        <Form.Item name="mileage" label="Mileage (km)">
          <InputNumber min={0} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="complaint" label="Customer's complaint">
          <Input.TextArea rows={2} placeholder="e.g. Grinding noise when braking" />
        </Form.Item>
      </Form>

      <QuickAddVehicleModal
        open={vehicleModalOpen}
        clientId={clientId}
        onClose={() => setVehicleModalOpen(false)}
        onCreated={(vehicle) => {
          setVehicleRefreshKey((k) => k + 1);
          form.setFieldsValue({ vehicle: vehicle._id });
          setVehicleModalOpen(false);
        }}
      />
    </Modal>
  );
}
