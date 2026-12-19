import { useNavigate } from 'react-router-dom';
import { ToolOutlined } from '@ant-design/icons';
import CrudModule from '@/modules/CrudModule/CrudModule';
import DynamicForm from '@/forms/DynamicForm';
import { fields } from './config';

export default function Vehicle() {
  const entity = 'vehicle';
  const navigate = useNavigate();
  const searchConfig = {
    displayLabels: ['make', 'model', 'licensePlate'],
    searchFields: 'make,model,licensePlate',
  };

  const Labels = {
    PANEL_TITLE: 'Vehicle',
    DATATABLE_TITLE: 'Vehicle List',
    ADD_NEW_ENTITY: 'Add New Vehicle',
    ENTITY_NAME: 'Vehicle',
  };

  const config = {
    entity,
    ...Labels,
    fields,
    searchConfig,
    deleteModalLabels: ['make', 'model', 'licensePlate'],
    // Visit history for the vehicle
    rowActions: [
      {
        key: 'jobs',
        label: 'Jobs',
        icon: <ToolOutlined />,
        onClick: (record) => navigate(`/jobs?vehicle=${record._id}`),
      },
    ],
  };

  return (
    <CrudModule
      createForm={<DynamicForm fields={fields} />}
      updateForm={<DynamicForm fields={fields} />}
      config={config}
    />
  );
}
