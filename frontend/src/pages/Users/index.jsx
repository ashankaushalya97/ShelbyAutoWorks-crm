import { useEffect, useState, useCallback } from 'react';
import { useSelector } from 'react-redux';
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import { PlusOutlined, EditOutlined, KeyOutlined } from '@ant-design/icons';
import { request } from '@/request';
import { selectCurrentAdmin } from '@/redux/auth/selectors';

// Admin-only page for managing logins. Backend: /api/admin/{list,create,update,password-update}
// in backend/src/controllers/coreControllers/userController.

const ROLE_OPTIONS = [
  { value: 'admin', label: 'Admin — full access' },
  { value: 'mechanic', label: 'Mechanic — day-to-day work, no settings or deletes' },
];

const DEMO_EMAIL = 'admin@admin.com';
const MIN_PASSWORD = 8;

function UserFormModal({ open, user, isSelf, onClose, onSaved }) {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const isEdit = Boolean(user);

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    if (user) form.setFieldsValue({ name: user.name, surname: user.surname, role: user.role });
  }, [open, user]);

  const onFinish = async (values) => {
    setSaving(true);
    const res = isEdit
      ? await request.patch({ entity: `admin/update/${user._id}`, jsonData: values })
      : await request.post({ entity: 'admin/create', jsonData: values });
    setSaving(false);
    if (res?.success) onSaved();
  };

  return (
    <Modal
      open={open}
      title={isEdit ? `Edit ${user.email}` : 'Add user'}
      okText={isEdit ? 'Save' : 'Create user'}
      onOk={() => form.submit()}
      confirmLoading={saving}
      onCancel={onClose}
      destroyOnClose
    >
      <Form form={form} layout="vertical" onFinish={onFinish} initialValues={{ role: 'mechanic' }}>
        <Form.Item name="name" label="First name" rules={[{ required: true }]}>
          <Input />
        </Form.Item>
        <Form.Item name="surname" label="Last name">
          <Input />
        </Form.Item>
        {!isEdit && (
          <>
            <Form.Item
              name="email"
              label="Email (used to log in)"
              rules={[{ required: true, type: 'email' }]}
            >
              <Input autoComplete="off" />
            </Form.Item>
            <Form.Item
              name="password"
              label="Temporary password"
              extra="Share it with the user privately; they can change it from their profile."
              rules={[{ required: true, min: MIN_PASSWORD }]}
            >
              <Input.Password autoComplete="new-password" />
            </Form.Item>
          </>
        )}
        <Form.Item
          name="role"
          label="Role"
          rules={[{ required: true }]}
          extra={isSelf ? "You can't change your own role." : null}
        >
          <Select options={ROLE_OPTIONS} disabled={isSelf} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

function ResetPasswordModal({ user, onClose }) {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);

  const onFinish = async ({ password }) => {
    setSaving(true);
    const res = await request.patch({
      entity: `admin/password-update/${user._id}`,
      jsonData: { password },
    });
    setSaving(false);
    if (res?.success) onClose();
  };

  return (
    <Modal
      open={Boolean(user)}
      title={user ? `Reset password for ${user.email}` : ''}
      okText="Reset password"
      onOk={() => form.submit()}
      confirmLoading={saving}
      onCancel={onClose}
      destroyOnClose
    >
      <Typography.Paragraph type="secondary">
        They will be logged out everywhere and must sign in with the new password.
      </Typography.Paragraph>
      <Form form={form} layout="vertical" onFinish={onFinish} preserve={false}>
        <Form.Item
          name="password"
          label="New password"
          rules={[{ required: true, min: MIN_PASSWORD }]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Form.Item
          name="confirm"
          label="Confirm new password"
          dependencies={['password']}
          rules={[
            { required: true },
            ({ getFieldValue }) => ({
              validator: (_, value) =>
                !value || value === getFieldValue('password')
                  ? Promise.resolve()
                  : Promise.reject(new Error('Passwords do not match')),
            }),
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
      </Form>
    </Modal>
  );
}

export default function Users() {
  const currentAdmin = useSelector(selectCurrentAdmin);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState({ open: false, user: null });
  const [resetting, setResetting] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await request.get({ entity: 'admin/list' });
    if (res?.success) setUsers(res.result);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const setEnabled = async (user, enabled) => {
    const res = await request.patch({ entity: `admin/update/${user._id}`, jsonData: { enabled } });
    if (res?.success) load();
  };

  const isMe = (user) => user._id === currentAdmin?._id;
  const demoAccountActive = users.some((u) => u.email === DEMO_EMAIL && u.enabled);

  const columns = [
    {
      title: 'Name',
      key: 'name',
      render: (_, u) => (
        <Space>
          {[u.name, u.surname].filter(Boolean).join(' ')}
          {isMe(u) && <Tag>You</Tag>}
        </Space>
      ),
    },
    { title: 'Email', dataIndex: 'email', key: 'email' },
    {
      title: 'Role',
      dataIndex: 'role',
      key: 'role',
      render: (role) => <Tag color={role === 'admin' ? 'blue' : 'default'}>{role}</Tag>,
    },
    {
      title: 'Status',
      dataIndex: 'enabled',
      key: 'enabled',
      render: (enabled) =>
        enabled ? <Tag color="green">Active</Tag> : <Tag color="red">Disabled</Tag>,
    },
    {
      title: '',
      key: 'actions',
      align: 'right',
      render: (_, u) => (
        <Space wrap>
          <Button
            size="small"
            icon={<EditOutlined />}
            onClick={() => setEditing({ open: true, user: u })}
          >
            Edit
          </Button>
          {!isMe(u) && (
            <Button size="small" icon={<KeyOutlined />} onClick={() => setResetting(u)}>
              Reset password
            </Button>
          )}
          {!isMe(u) &&
            (u.enabled ? (
              <Popconfirm
                title="Disable this account?"
                description="They will be logged out and unable to sign in."
                okText="Disable"
                okButtonProps={{ danger: true }}
                onConfirm={() => setEnabled(u, false)}
              >
                <Button size="small" danger>
                  Disable
                </Button>
              </Popconfirm>
            ) : (
              <Button size="small" onClick={() => setEnabled(u, true)}>
                Enable
              </Button>
            ))}
        </Space>
      ),
    },
  ];

  return (
    <Card
      title="Users"
      extra={
        <Button
          type="primary"
          icon={<PlusOutlined />}
          onClick={() => setEditing({ open: true, user: null })}
        >
          Add user
        </Button>
      }
    >
      {demoAccountActive && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message={`The default ${DEMO_EMAIL} account is still active`}
          description="If it still uses the default password, anyone can sign in as an admin. Disable it, or reset its password."
        />
      )}

      <Table
        rowKey="_id"
        columns={columns}
        dataSource={users}
        loading={loading}
        pagination={false}
        scroll={{ x: true }}
      />

      <UserFormModal
        open={editing.open}
        user={editing.user}
        isSelf={Boolean(editing.user) && isMe(editing.user)}
        onClose={() => setEditing({ open: false, user: null })}
        onSaved={() => {
          setEditing({ open: false, user: null });
          load();
        }}
      />
      <ResetPasswordModal user={resetting} onClose={() => setResetting(null)} />
    </Card>
  );
}
