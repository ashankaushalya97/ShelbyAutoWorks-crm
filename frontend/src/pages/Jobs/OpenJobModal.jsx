import { useState } from 'react';
import { Button, Form, Input, InputNumber, Modal, Space } from 'antd';
import { CarOutlined, UserAddOutlined } from '@ant-design/icons';
import AutoCompleteAsync from '@/components/AutoCompleteAsync';
import VehicleSelectAsync from '@/components/VehicleSelectAsync';
import QuickAddVehicleModal from '@/components/QuickAddVehicleModal';
import QuickAddCustomerModal from '@/components/QuickAddCustomerModal';
import { request } from '@/request';

// Opens a job when a vehicle arrives: customer → one of their vehicles,
// mileage and what the customer reported. Calls onOpened(job).
export default function OpenJobModal({ open, onClose, onOpened }) {
  const [form] = Form.useForm();
  const clientId = Form.useWatch('client', form);
  const [saving, setSaving] = useState(false);
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [vehicleRefreshKey, setVehicleRefreshKey] = useState(0);
  // Remount the customer search with a just-added customer selected
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [clientInitialValue, setClientInitialValue] = useState(null);
  const [clientKey, setClientKey] = useState(0);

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
        {/* The form field is the hidden input, set only when a customer is picked —
            naming the outer item would feed it the search text as it is typed */}
        <Form.Item label="Customer" required>
          <Form.Item
            name="client"
            noStyle
            rules={[{ required: true, message: 'Choose the customer' }]}
          >
            <input type="hidden" />
          </Form.Item>
          <Space.Compact style={{ width: '100%' }}>
            <div style={{ flex: 1 }}>
              <AutoCompleteAsync
                key={clientKey}
                entity={'client'}
                displayLabels={['name']}
                searchFields={'name'}
                value={clientInitialValue}
                onChange={(val) => {
                  form.setFieldsValue({ client: val, vehicle: undefined });
                }}
              />
            </div>
            <Button
              icon={<UserAddOutlined />}
              onClick={() => setCustomerModalOpen(true)}
              title="Add new customer"
            />
          </Space.Compact>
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

      <QuickAddCustomerModal
        open={customerModalOpen}
        onClose={() => setCustomerModalOpen(false)}
        onCreated={(customer) => {
          setClientInitialValue(customer);
          setClientKey((k) => k + 1);
          form.setFieldsValue({ client: customer._id, vehicle: undefined });
          setCustomerModalOpen(false);
        }}
      />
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
