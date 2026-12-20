import * as cdk from 'aws-cdk-lib'
import { SantaBackendStack } from '../lib/santa-backend-stack'

const app = new cdk.App()
new SantaBackendStack(app, 'SantaBackendStack', {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION,
  },
})
