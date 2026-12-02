// Freight Desk on Azure (EU), the smallest setup that stays running.
// One resource group holds: image registry, database, file disk and the app.
// Run once by hand (see docs/GO_LIVE.md); the deploy workflow only swaps the image after that.

@description('Short prefix for resource names.')
param name string = 'freightdesk'

@allowed(['polandcentral', 'belgiumcentral', 'italynorth'])
param location string = 'polandcentral'

@description('Image to run. The first run uses the public placeholder; the workflow replaces it.')
param image string = 'mcr.microsoft.com/k8se/quickstart:latest'

@description('Database admin password. Letters and digits only, so it is safe inside a URL.')
@secure()
param databasePassword string

var suffix = uniqueString(resourceGroup().id)
var registryName = 'acr${suffix}'
var storageName = 'st${suffix}'
var databaseAdmin = 'freightadmin'
var databaseName = 'freight'
var diskMount = '/data'
var appPort = 3000
var nodeUserId = '1000'
var acrPullRole = '7f951dda-4ed3-4680-a7ca-43fe172d538d'

resource logs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: '${name}-logs'
  location: location
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: 30
    workspaceCapping: { dailyQuotaGb: 1 }
  }
}

resource registry 'Microsoft.ContainerRegistry/registries@2023-07-01' = {
  name: registryName
  location: location
  sku: { name: 'Basic' }
  properties: { adminUserEnabled: false }
}

resource identity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: '${name}-id'
  location: location
}

resource pullRights 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(registry.id, identity.id, acrPullRole)
  scope: registry
  properties: {
    principalId: identity.properties.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', acrPullRole)
  }
}

resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: storageName
  location: location
  kind: 'StorageV2'
  sku: { name: 'Standard_LRS' }
  properties: { minimumTlsVersion: 'TLS1_2', allowBlobPublicAccess: false }
  resource files 'fileServices' = {
    name: 'default'
    resource share 'shares' = { name: 'data' }
  }
}

resource database 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' = {
  name: '${name}-pg-${suffix}'
  location: location
  sku: { name: 'Standard_B1ms', tier: 'Burstable' }
  properties: {
    version: '16'
    administratorLogin: databaseAdmin
    administratorLoginPassword: databasePassword
    storage: { storageSizeGB: 32 }
    backup: { backupRetentionDays: 7 }
  }
  resource appDatabase 'databases' = { name: databaseName }
  // 0.0.0.0 means "other Azure services"; the password and TLS protect the rest.
  resource allowAzure 'firewallRules' = {
    name: 'allow-azure'
    properties: { startIpAddress: '0.0.0.0', endIpAddress: '0.0.0.0' }
  }
}

resource environment 'Microsoft.App/managedEnvironments@2024-03-01' = {
  name: '${name}-env'
  location: location
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logs.properties.customerId
        sharedKey: logs.listKeys().primarySharedKey
      }
    }
  }
  resource disk 'storages' = {
    name: 'data'
    properties: {
      azureFile: {
        accountName: storage.name
        accountKey: storage.listKeys().keys[0].value
        shareName: 'data'
        accessMode: 'ReadWrite'
      }
    }
  }
}

var appOrigin = 'https://${name}.${environment.properties.defaultDomain}'

resource app 'Microsoft.App/containerApps@2024-03-01' = {
  name: name
  location: location
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: { '${identity.id}': {} }
  }
  dependsOn: [pullRights]
  properties: {
    managedEnvironmentId: environment.id
    configuration: {
      ingress: { external: true, targetPort: appPort }
      registries: [{ server: registry.properties.loginServer, identity: identity.id }]
      secrets: [
        {
          name: 'database-url'
          value: 'postgresql://${databaseAdmin}:${databasePassword}@${database.properties.fullyQualifiedDomainName}:5432/${databaseName}?sslmode=require'
        }
      ]
    }
    template: {
      // One copy only: files live on one disk and the migrations run on start.
      scale: { minReplicas: 1, maxReplicas: 1 }
      containers: [
        {
          name: 'app'
          image: image
          resources: { cpu: json('0.5'), memory: '1Gi' }
          env: [
            { name: 'APP_ORIGIN', value: appOrigin }
            { name: 'API_ORIGIN', value: appOrigin }
            { name: 'COOKIE_SECURE', value: 'true' }
            { name: 'TRUST_PROXY', value: 'true' }
            { name: 'STORAGE_MODE', value: 'local' }
            { name: 'DATABASE_URL', secretRef: 'database-url' }
          ]
          volumeMounts: [{ volumeName: 'data', mountPath: diskMount }]
        }
      ]
      volumes: [
        {
          name: 'data'
          storageType: 'AzureFile'
          storageName: environment::disk.name
          mountOptions: 'uid=${nodeUserId},gid=${nodeUserId},dir_mode=0770,file_mode=0660'
        }
      ]
    }
  }
}

output address string = appOrigin
output registry string = registry.name
output appName string = app.name
