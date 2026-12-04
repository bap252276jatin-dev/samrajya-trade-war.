<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:cbbf14b75d78ba75c3b36ec7c5dd2238943085a5d8f14e4aa61b776ea9a23345 -->

# ContactSheet

ContactSheet accepts LinkedIn personal and company profile links from an XLSX or CSV file or a pasted list. It checks publicly accessible profile pages for explicitly published names, designations, email addresses and phone numbers, and exports the results to XLSX. Existing name, designation, email and phone columns in an uploaded sheet are retained.

## Run locally

Requires Node.js 18.17 or later. Run `npm ci`, then `npm start`; open http://localhost:3000. Set `PORT` to change the port.

## Use

Upload the first sheet of an XLSX or a CSV with a column named LinkedIn, LinkedIn URL, LinkedIn Profile URL, Profile URL, or URL. Optional columns include Name, Designation, Email and Phone. Hyperlinked XLSX cells are supported. You can also paste one profile URL per line. A batch can contain up to 100 rows and uploaded files may be up to 5 MB. Click **Find contacts** and then **Export Excel**. Rows and results are kept in the current browser session and are not stored on the server.

Only information explicitly available on the public page is extracted; unavailable fields are left blank. LinkedIn may restrict automated requests or require sign-in. In those cases the row is marked Unavailable and existing spreadsheet values remain intact. This app does not authenticate to LinkedIn or access private profile information.

Run `npm test` for import, export, URL validation and extraction tests.


<!-- /coderabbit-ai-generated:v1 -->