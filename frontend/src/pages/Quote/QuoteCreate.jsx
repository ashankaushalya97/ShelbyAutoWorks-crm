import useLanguage from '@/locale/useLanguage';
import CreateQuoteModule from '@/modules/QuoteModule/CreateQuoteModule';

export default function QuoteCreate() {
  const translate = useLanguage();

  const entity = 'quote';

  const Labels = {
    PANEL_TITLE: translate('quotation'),
    DATATABLE_TITLE: translate('quotation_list'),
    ADD_NEW_ENTITY: translate('add_new_quotation'),
    ENTITY_NAME: translate('quotation'),
  };

  const configPage = {
    entity,
    ...Labels,
  };
  return <CreateQuoteModule config={configPage} />;
}
