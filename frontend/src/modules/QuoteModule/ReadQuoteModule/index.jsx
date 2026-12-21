import NotFound from '@/components/NotFound';
import { ErpLayout } from '@/layout';
import ReadItem from '@/modules/ErpPanelModule/ReadItem';

import PageLoader from '@/components/PageLoader';
import { erp } from '@/redux/erp/actions';

import { selectReadItem } from '@/redux/erp/selectors';
import { useLayoutEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useParams } from 'react-router-dom';
import { Button } from 'antd';
import { PrinterOutlined } from '@ant-design/icons';
import { API_BASE_URL } from '@/config/serverApiConfig';
import storePersist from '@/redux/storePersist';

export default function ReadQuoteModule({ config }) {
  const dispatch = useDispatch();
  const { id } = useParams();

  useLayoutEffect(() => {
    dispatch(erp.read({ entity: config.entity, id }));
  }, [id]);

  const { result: currentResult, isSuccess, isLoading = true } = useSelector(selectReadItem);

  // Same printable page as the bill, opened in a new tab
  const handlePrint = () => {
    const token = storePersist.get('auth')?.current?.token;
    window.open(`${API_BASE_URL}quote/print/${id}?token=${token}`, '_blank');
  };

  if (isLoading) {
    return (
      <ErpLayout>
        <PageLoader />
      </ErpLayout>
    );
  } else
    return (
      <ErpLayout>
        {isSuccess ? (
          <>
            <div style={{ marginBottom: 16, textAlign: 'right' }}>
              <Button type="primary" icon={<PrinterOutlined />} onClick={handlePrint} size="large">
                Print Quotation
              </Button>
            </div>
            <ReadItem config={config} selectedItem={currentResult} />
          </>
        ) : (
          <NotFound entity={config.entity} />
        )}
      </ErpLayout>
    );
}
