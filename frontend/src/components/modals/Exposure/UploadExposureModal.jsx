import React from "react";
import BulkUploadModal from "../BulkUploadModal";
import { downloadExposureTemplate, uploadExposureFile } from "../../../utils/api";

const STEPS = [
  "Download the template (all active accounts are pre-filled with their current AR / AP).",
  "Enter New AR and/or New AP. Leave a cell blank to keep that balance unchanged.",
  "Upload the file. The difference is saved in each account's history.",
];

const UploadExposureModal = ({ isOpen, onClose, onUploaded }) => (
  <BulkUploadModal
    isOpen={isOpen}
    onClose={onClose}
    onUploaded={onUploaded}
    title="Upload Exposure"
    subtitle="Set account AR / AP balances from an Excel file"
    steps={STEPS}
    notice="New AR / New AP replace the current balances. Review the file carefully before uploading."
    templateFileName="account_exposure_upload_template.xlsx"
    successLabel="Updated"
    uploadLabel="Upload Exposure"
    downloadTemplate={downloadExposureTemplate}
    uploadFile={uploadExposureFile}
  />
);

export default UploadExposureModal;