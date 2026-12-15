import React from "react";
import BulkUploadModal from "../BulkUploadModal";
import { downloadExposureTemplate, uploadExposureFile } from "../../../utils/api";

const STEPS = [
  "Download the template (all active accounts are pre-filled with their current Net Exposure).",
  "Enter New Net. Positive = receivable, negative = payable. Leave a cell blank to keep the current value.",
  "Upload the file. The difference is saved in each account's history.",
];

const UploadExposureModal = ({ isOpen, onClose, onUploaded }) => (
  <BulkUploadModal
    isOpen={isOpen}
    onClose={onClose}
    onUploaded={onUploaded}
    title="Upload Exposure"
    subtitle="Set account Net Exposure from an Excel file"
    steps={STEPS}
    notice="New Net replaces the current Net Exposure. Unbilled usage is not changed. Review the file carefully before uploading."
    templateFileName="account_exposure_upload_template.xlsx"
    successLabel="Updated"
    uploadLabel="Upload Exposure"
    downloadTemplate={downloadExposureTemplate}
    uploadFile={uploadExposureFile}
  />
);

export default UploadExposureModal;