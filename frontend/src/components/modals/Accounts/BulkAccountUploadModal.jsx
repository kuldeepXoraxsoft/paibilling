import React from "react";
import BulkUploadModal from "../BulkUploadModal";
import { downloadAccountBulkTemplate, uploadAccountsBulk } from "../../../utils/api";

const STEPS = [
  "Download the template (dropdowns are filled from the system).",
  "Fill one account per row. Pick values from the dropdowns.",
  "Upload the file. IDs and codes are generated automatically.",
];

const BulkAccountUploadModal = ({ isOpen, onClose, onUploaded }) => (
  <BulkUploadModal
    isOpen={isOpen}
    onClose={onClose}
    onUploaded={onUploaded}
    title="Bulk Upload Accounts"
    subtitle="Import multiple customers / vendors from an Excel file"
    steps={STEPS}
    maxRows={1000}
    templateFileName="account_bulk_upload_template.xlsx"
    successLabel="Created"
    uploadLabel="Upload Accounts"
    downloadTemplate={downloadAccountBulkTemplate}
    uploadFile={uploadAccountsBulk}
  />
);

export default BulkAccountUploadModal;