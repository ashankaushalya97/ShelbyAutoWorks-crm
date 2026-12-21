import { useState, useEffect, useRef } from 'react';
import dayjs from 'dayjs';
import { Form, Input, Button, Select, Divider, Row, Col, Modal, Typography, Space } from 'antd';
import { PlusOutlined, UserAddOutlined, CarOutlined } from '@ant-design/icons';
import { DatePicker } from 'antd';

import AutoCompleteAsync from '@/components/AutoCompleteAsync';
import VehicleSelectAsync from '@/components/VehicleSelectAsync';
import QuickAddVehicleModal from '@/components/QuickAddVehicleModal';
import QuickAddCustomerModal from '@/components/QuickAddCustomerModal';
import ItemRow from '@/modules/ErpPanelModule/ItemRow';
import { useDate } from '@/settings';
import useLanguage from '@/locale/useLanguage';
import { request } from '@/request';

const { Text } = Typography;

export default function InvoiceForm({ subTotal = 0, current = null }) {
  return <LoadInvoiceForm subTotal={subTotal} current={current} />;
}

function LoadInvoiceForm({ subTotal = 0, current = null }) {
  const translate = useLanguage();
  const { dateFormat } = useDate();
  const form = Form.useFormInstance();

  const [currentYear] = useState(() => new Date().getFullYear());

  // Preview the next invoice number on the create form
  const [previewInvoiceNumber, setPreviewInvoiceNumber] = useState('');
  useEffect(() => {
    if (!current) {
      request
        .get({ entity: `invoice/nextNumber?date=${new Date().toISOString()}` })
        .then((res) => {
          if (res?.result?.invoiceNumber) setPreviewInvoiceNumber(res.result.invoiceNumber);
        })
        .catch(() => {});
    }
  }, [current]);

  // Client state — key forces AutoCompleteAsync re-mount when a new client is created inline
  const [selectedClientId, setSelectedClientId] = useState(
    current?.client?._id || current?.client || null
  );
  const [clientInitialValue, setClientInitialValue] = useState(current?.client || null);
  const [clientKey, setClientKey] = useState(0);

  // Vehicle refresh key — increment to force VehicleSelectAsync to refetch
  const [vehicleRefreshKey, setVehicleRefreshKey] = useState(0);

  // Quick-add customer modal
  const [customerModalOpen, setCustomerModalOpen] = useState(false);

  // Quick-add vehicle modal
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);

  const addField = useRef(false);

  useEffect(() => {
    if (addField.current) addField.current.click();
  }, []);

  useEffect(() => {
    if (current) {
      const { year, number } = current;
      if (year) form?.setFieldValue?.('year', year);
      if (number) form?.setFieldValue?.('number', number);
    }
  }, [current]);

  const handleCustomerAdded = (newClient) => {
    // Force AutoCompleteAsync to re-mount with the new client pre-selected
    setClientInitialValue(newClient);
    setClientKey((k) => k + 1);
    setSelectedClientId(newClient._id);
    form?.setFieldValue?.('client', newClient._id);
    setCustomerModalOpen(false);
  };

  const handleVehicleAdded = (vehicle) => {
    // Trigger VehicleSelectAsync refetch, then select the new vehicle
    setVehicleRefreshKey((k) => k + 1);
    form?.setFieldValue?.('vehicle', vehicle._id);
    setVehicleModalOpen(false);
  };

  return (
    <>
      {/* Row 1: Customer + Vehicle */}
      <Row gutter={[12, 0]}>
        <Col span={10}>
          {/* The form field is the hidden input, set only when a customer is picked —
              naming the outer item would feed it the search text as it is typed */}
          <Form.Item label={translate('Customer')} required>
            <Form.Item
              name="client"
              noStyle
              rules={[{ required: true, message: 'Please select a customer' }]}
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
                    setSelectedClientId(val);
                    form?.setFieldValue?.('client', val);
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
        </Col>
        <Col span={10}>
          <Form.Item label="Vehicle">
            <Space.Compact style={{ width: '100%' }}>
              <div style={{ flex: 1 }}>
                <Form.Item name="vehicle" noStyle>
                  <VehicleSelectAsync clientId={selectedClientId} refreshKey={vehicleRefreshKey} />
                </Form.Item>
              </div>
              <Button
                icon={<CarOutlined />}
                disabled={!selectedClientId}
                onClick={() => setVehicleModalOpen(true)}
                title="Add new vehicle"
              />
            </Space.Compact>
          </Form.Item>
        </Col>
        <Col span={4}>
          <Form.Item name="status" label={translate('Status')} initialValue={'draft'}>
            <Select
              options={[
                { value: 'draft', label: translate('Draft') },
                { value: 'pending', label: translate('Pending') },
                { value: 'sent', label: translate('Sent') },
                { value: 'paid', label: translate('Paid') },
              ]}
            />
          </Form.Item>
        </Col>
      </Row>

      {/* Row 2: Invoice# (read-only) + Payment Method + Date + Due Date */}
      <Row gutter={[12, 0]}>
        <Col span={6}>
          <Form.Item label="Invoice #">
            <Text
              strong
              style={{ fontSize: 14, lineHeight: '32px', display: 'block', color: '#1677ff' }}
            >
              {current?.invoiceNumber || previewInvoiceNumber || '…'}
            </Text>
          </Form.Item>
        </Col>
        <Col span={6}>
          <Form.Item name="paymentMethod" label="Payment Method" initialValue="cash">
            <Select
              options={[
                { value: 'cash', label: 'Cash' },
                { value: 'card', label: 'Card' },
                { value: 'other', label: 'Other' },
              ]}
            />
          </Form.Item>
        </Col>
        <Col span={6}>
          <Form.Item
            name="date"
            label={translate('Date')}
            rules={[{ required: true, type: 'object' }]}
            initialValue={dayjs()}
          >
            <DatePicker style={{ width: '100%' }} format={dateFormat} />
          </Form.Item>
        </Col>
        <Col span={6}>
          <Form.Item
            name="expiredDate"
            label="Due Date"
            rules={[{ required: true, type: 'object' }]}
            initialValue={dayjs().add(30, 'days')}
          >
            <DatePicker style={{ width: '100%' }} format={dateFormat} />
          </Form.Item>
        </Col>
      </Row>

      {/* Row 3: Notes */}
      <Row gutter={[12, 0]}>
        <Col span={24}>
          <Form.Item label={translate('Note')} name="notes">
            <Input placeholder="Any notes about this job..." />
          </Form.Item>
        </Col>
      </Row>

      {/* Hidden fields required by backend */}
      <Form.Item name="number" hidden initialValue={1}>
        <Input type="hidden" />
      </Form.Item>
      <Form.Item name="year" hidden initialValue={currentYear}>
        <Input type="hidden" />
      </Form.Item>
      <Form.Item name="taxRate" hidden initialValue={0}>
        <Input type="hidden" />
      </Form.Item>

      <Divider dashed />

      {/* Items table */}
      <Row gutter={[12, 12]} style={{ position: 'relative' }}>
        <Col span={6}>
          <p>{translate('Item')}</p>
        </Col>
        <Col span={8}>
          <p>{translate('Description')}</p>
        </Col>
        <Col span={3}>
          <p>{translate('Quantity')}</p>
        </Col>
        <Col span={4}>
          <p>{translate('Price')}</p>
        </Col>
        <Col span={3}>
          <p>{translate('Total')}</p>
        </Col>
      </Row>

      <Form.List name="items">
        {(fields, { add, remove }) => (
          <>
            {fields.map((field) => (
              <ItemRow key={field.key} remove={remove} field={field} current={current} />
            ))}
            <Form.Item>
              <Button
                type="dashed"
                onClick={() => add()}
                block
                icon={<PlusOutlined />}
                ref={addField}
              >
                {translate('Add field')}
              </Button>
            </Form.Item>
          </>
        )}
      </Form.List>

      <Divider dashed />

      {/* Total — right-aligned plain display, no editable input */}
      <div
        style={{ display: 'flex', justifyContent: 'flex-end', paddingRight: 32, paddingBottom: 16 }}
      >
        <Text strong style={{ fontSize: 16, marginRight: 12 }}>
          Total:
        </Text>
        <Text strong style={{ fontSize: 16, minWidth: 140, textAlign: 'right' }}>
          LKR {Number(subTotal || 0).toLocaleString('en-LK', { minimumFractionDigits: 2 })}
        </Text>
      </div>

      {/* Quick-add Customer Modal */}
      <QuickAddCustomerModal
        open={customerModalOpen}
        onClose={() => setCustomerModalOpen(false)}
        onCreated={handleCustomerAdded}
      />

      {/* Quick-add Vehicle Modal */}
      <QuickAddVehicleModal
        open={vehicleModalOpen}
        clientId={selectedClientId}
        onClose={() => setVehicleModalOpen(false)}
        onCreated={handleVehicleAdded}
      />
    </>
  );
}
