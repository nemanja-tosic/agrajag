export interface ErrorObject {
  errors: {
    id?: string;
    status: string;
    title?: string;
    detail?: string;
    source?: ErrorSource;
    meta?: Record<string, any>;
  }[];
  meta?: Record<string, any>;
}

/**
 * What in the request an error is about: a JSON pointer into the body, a query parameter or a
 * header.
 */
export interface ErrorSource {
  pointer?: string;
  parameter?: string;
  header?: string;
}
