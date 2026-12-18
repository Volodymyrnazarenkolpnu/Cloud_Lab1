const { app } = require("@azure/functions");
const { BlobServiceClient, generateBlobSASQueryParameters, BlobSASPermissions } = require("@azure/storage-blob");

app.http("getCameraUploadUrl", {
  methods: ["POST"],
  route: "camera/{sensor_id}/upload-url",
  handler: async (request, context) => {
    const sensorId = request.params.sensor_id;
    const blobName = `${sensorId}/${Date.now()}.jpg`;

    const sasToken = generateBlobSASQueryParameters({
      containerName: "camera-snapshots",
      blobName: blobName,
      permissions: BlobSASPermissions.parse("w"),
      startsOn: new Date(),
      expiresOn: new Date(Date.now() + 5 * 60 * 1000)
    }, sharedKeyCredential).toString();

    return {
      status: 200,
      jsonBody: {
        upload_url: `https://${accountName}.blob.core.windows.net/camera-snapshots/${blobName}?${sasToken}`,
        blob_path: blobName
      }
    };
  }
});